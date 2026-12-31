import "server-only";
import { eq, like, or } from "drizzle-orm";
import { recordAudit } from "@/core/audit";
import { withTransaction, type Tx } from "@/core/db";
import { getEntitlements, setEntitlement, type EntitlementKey, type Entitlements } from "@/core/entitlements";
import { AppError } from "@/core/errors";
import { newId } from "@/core/ids";
import { organizations } from "@/core/tenancy/schema";
import { assertCan, assertSuperAdmin, type PlatformActor, type TenancyActor } from "../access";
import { countActiveMembers, countActiveStores } from "../queries";
import { RESERVED_ORG_SLUGS, type OrgUsage } from "../types";
import {
  slugFromName,
  type EntitlementsUpdateInput,
  type OrganizationCreateInput,
  type OrganizationStatusInput,
  type OrganizationUpdateInput,
} from "../validators";
import { addMember, type MemberCreated } from "./members";
import { lockOrganization, onUniqueViolation } from "./shared";
import { addStore } from "./stores";

export type OrganizationCreated = {
  orgId: string;
  orgSlug: string;
  store: { storeId: string; code: string } | null;
  owner: MemberCreated;
};

const SLUG_TAKEN = "This web address is already used by another organization.";

/** The requested slug if free, or one derived from the name with a numeric suffix. */
async function resolveSlug(tx: Tx, requested: string | undefined, name: string): Promise<string> {
  const base = requested ?? slugFromName(name);
  // Leaves room for a suffix within the slug length limit.
  const stem = base.slice(0, 44).replace(/-+$/, "");
  const rows = await tx
    .select({ slug: organizations.slug })
    .from(organizations)
    .where(or(eq(organizations.slug, base), like(organizations.slug, `${stem}-%`)));
  const taken = new Set([...rows.map((r) => r.slug), ...RESERVED_ORG_SLUGS]);
  if (!taken.has(base)) return base;
  if (requested) throw new AppError("CONFLICT", SLUG_TAKEN);
  let n = 2;
  while (taken.has(`${stem}-${n}`)) n++;
  return `${stem}-${n}`;
}

async function writeEntitlements(tx: Tx, orgId: string, values: Partial<Entitlements>, actorUserId: string) {
  for (const [key, value] of Object.entries(values)) {
    await setEntitlement(tx, orgId, key as EntitlementKey, value, actorUserId);
  }
}

/**
 * Onboards an organization (super admin): entitlements, an optional first store and the owner account, in one
 * transaction. Per-org defaults of later modules are created lazily by those modules.
 */
export async function createOrganization(
  user: PlatformActor,
  input: OrganizationCreateInput,
): Promise<OrganizationCreated> {
  assertSuperAdmin(user);
  const { slug, entitlements, firstStore, owner, ...profile } = input;
  return onUniqueViolation(
    {
      rsl_uq_organizations_slug: SLUG_TAKEN,
      rsl_uq_users_email: "A user with this email was just created. Try again.",
    },
    () =>
      withTransaction(user, async (tx) => {
        const orgId = newId();
        const orgSlug = await resolveSlug(tx, slug, profile.name);
        const values = {
          ...profile,
          slug: orgSlug,
          trialEndsAt: profile.status === "trial" ? profile.trialEndsAt : null,
        };
        await tx.insert(organizations).values({ id: orgId, ...values, createdBy: user.userId, updatedBy: user.userId });
        const actor: TenancyActor = { ...user, db: tx, orgId, role: null };
        await writeEntitlements(tx, orgId, entitlements, user.userId);
        await recordAudit(tx, actor, {
          action: "organization.create",
          entityType: "organization",
          entityId: orgId,
          orgId,
          storeId: null,
          summary: `Created organization ${values.name} (${orgSlug})`,
          after: { ...values, entitlements },
        });
        const store = firstStore ? await addStore(tx, actor, firstStore) : null;
        const member = await addMember(tx, actor, { ...owner, role: "owner", allStores: true, storeIds: [] });
        return { orgId, orgSlug, store, owner: member };
      }),
  );
}

/** Updates the organization profile. Platform notes change only when the super admin saves. */
export async function updateOrganization(actor: TenancyActor, input: OrganizationUpdateInput): Promise<void> {
  assertCan(actor, "org.settings.manage");
  const { notes, ...profile } = input;
  const changes = actor.platformRole === "super_admin" && notes !== undefined ? { ...profile, notes } : profile;
  await withTransaction(actor, async (tx) => {
    const org = await lockOrganization(tx, actor.orgId);
    await tx
      .update(organizations)
      .set({ ...changes, updatedBy: actor.userId })
      .where(eq(organizations.id, org.id));
    await recordAudit(tx, actor, {
      action: "organization.update",
      entityType: "organization",
      entityId: org.id,
      orgId: org.id,
      storeId: null,
      summary: `Updated organization ${changes.name}`,
      before: Object.fromEntries(Object.keys(changes).map((k) => [k, org[k as keyof typeof org]])),
      after: changes,
    });
  });
}

/** Trial, activate, suspend or reactivate (super admin), with a reason. Suspended organizations are read-only. */
export async function setOrganizationStatus(actor: TenancyActor, input: OrganizationStatusInput): Promise<void> {
  assertSuperAdmin(actor);
  await withTransaction(actor, async (tx) => {
    const org = await lockOrganization(tx, actor.orgId);
    const trialEndsAt = input.status === "trial" ? input.trialEndsAt : null;
    await tx
      .update(organizations)
      .set({ status: input.status, trialEndsAt, updatedBy: actor.userId })
      .where(eq(organizations.id, org.id));
    let verb = "status_change";
    if (input.status === "suspended") verb = "suspend";
    else if (org.status === "suspended") verb = "reactivate";
    await recordAudit(tx, actor, {
      action: `organization.${verb}`,
      entityType: "organization",
      entityId: org.id,
      orgId: org.id,
      storeId: null,
      summary: `Status ${org.status} to ${input.status}: ${input.reason}`,
      before: { status: org.status, trialEndsAt: org.trialEndsAt },
      after: { status: input.status, trialEndsAt, reason: input.reason },
    });
  });
}

/** Sets limits and features (super admin). Lowering a limit below usage only blocks new creations. */
export async function updateEntitlements(
  actor: TenancyActor,
  input: EntitlementsUpdateInput,
): Promise<{ entitlements: Entitlements; usage: OrgUsage }> {
  assertSuperAdmin(actor);
  return withTransaction(actor, async (tx) => {
    const org = await lockOrganization(tx, actor.orgId);
    const before = await getEntitlements(tx, org.id);
    const changed = Object.fromEntries(
      Object.entries(input.entitlements).filter(([key, value]) => before[key as EntitlementKey] !== value),
    ) as Partial<Entitlements>;
    const keys = Object.keys(changed) as EntitlementKey[];
    if (keys.length > 0) {
      await writeEntitlements(tx, org.id, changed, actor.userId);
      await recordAudit(tx, actor, {
        action: "organization.entitlements_update",
        entityType: "organization",
        entityId: org.id,
        orgId: org.id,
        storeId: null,
        summary: `Changed ${keys.join(", ")}`,
        before: Object.fromEntries(keys.map((k) => [k, before[k]])),
        after: changed,
      });
    }
    return {
      entitlements: { ...before, ...changed },
      usage: {
        activeStores: await countActiveStores(tx, org.id),
        activeUsers: await countActiveMembers(tx, org.id),
      },
    };
  });
}
