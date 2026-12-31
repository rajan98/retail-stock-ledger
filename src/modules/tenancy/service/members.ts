// Accounts and memberships (spec 05 §1.1, §3; ADR-0013). Passwords are never logged or audited.
import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { recordAudit } from "@/core/audit";
import { getAuth } from "@/core/auth/provider";
import { users } from "@/core/auth/schema";
import { withTransaction, type Tx } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { AppError } from "@/core/errors";
import { memberships, membershipStores } from "@/core/tenancy/schema";
import type { OrgRole } from "@/core/tenancy/types";
import { assertCan, mayManageOwners, passwordSetDenial, type TenancyActor } from "../access";
import {
  storeAccessProblem,
  type MemberCreateInput,
  type MemberPasswordInput,
  type MemberStatusInput,
  type MemberUpdateInput,
} from "../validators";
import { assertStoresInOrg, assertWithinLimit, lockOrganization, onUniqueViolation } from "./shared";

type Access = { role: OrgRole; allStores: boolean; storeIds: string[] };

export type MemberCreated = {
  membershipId: string;
  userId: string;
  /** The email already had an account: only the membership was added; name and password are unchanged. */
  existingAccount: boolean;
};

function assertOwnerRule(actor: TenancyActor, touchesOwner: boolean): void {
  if (touchesOwner && !mayManageOwners(actor)) {
    throw new AppError("FORBIDDEN", "Only an owner can add, change or disable owners.");
  }
}

function assertAccessRules(access: Access): void {
  const problem = storeAccessProblem(access);
  if (problem) throw new AppError("VALIDATION", `${problem}.`);
}

async function writeStoreAccess(tx: Tx, membershipId: string, access: Access): Promise<void> {
  await tx.delete(membershipStores).where(eq(membershipStores.membershipId, membershipId));
  if (access.allStores || access.storeIds.length === 0) return;
  await tx.insert(membershipStores).values(access.storeIds.map((storeId) => ({ membershipId, storeId })));
}

async function readStoreIds(tx: Tx, membershipId: string): Promise<string[]> {
  const rows = await tx
    .select({ storeId: membershipStores.storeId })
    .from(membershipStores)
    .where(eq(membershipStores.membershipId, membershipId));
  return rows.map((r) => r.storeId);
}

async function loadMember(tx: Tx, actor: TenancyActor, membershipId: string) {
  const [row] = await tx
    .select({
      id: memberships.id,
      userId: memberships.userId,
      role: memberships.role,
      allStores: memberships.allStores,
      status: memberships.status,
      email: users.email,
      platformRole: users.platformRole,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(scopeOrg(memberships, actor), eq(memberships.id, membershipId)));
  if (!row) throw new AppError("NOT_FOUND", "Member not found.");
  return row;
}

/** An organization always keeps at least one active owner whose account is not disabled. */
async function assertAnotherOwner(tx: Tx, actor: TenancyActor, membershipId: string): Promise<void> {
  const [other] = await tx
    .select({ id: memberships.id })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(
      and(
        scopeOrg(memberships, actor),
        ne(memberships.id, membershipId),
        eq(memberships.role, "owner"),
        eq(memberships.status, "active"),
        eq(users.status, "active"),
      ),
    )
    .limit(1);
  if (!other) throw new AppError("INVALID_STATE", "The organization needs at least one active owner.");
}

/** Adds a member inside `tx`, which must already hold the organization lock. Used by `createOrganization` too. */
export async function addMember(tx: Tx, actor: TenancyActor, input: MemberCreateInput): Promise<MemberCreated> {
  assertOwnerRule(actor, input.role === "owner");
  assertAccessRules(input);
  await assertStoresInOrg(tx, actor.orgId, input.storeIds);

  const email = input.email.trim().toLowerCase();
  const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (existing) {
    const [member] = await tx
      .select({ status: memberships.status })
      .from(memberships)
      .where(and(scopeOrg(memberships, actor), eq(memberships.userId, existing.id)));
    if (member) {
      throw new AppError(
        "CONFLICT",
        member.status === "disabled"
          ? "This user is already a member but disabled. Reactivate them instead."
          : "This user is already a member of the organization.",
      );
    }
  }
  await assertWithinLimit(tx, actor.orgId, "users.max");

  let userId = existing?.id;
  if (!userId) {
    if (!input.password) throw new AppError("VALIDATION", "Enter a password for the new account.");
    ({ id: userId } = await getAuth().createUser(tx, { name: input.name, email, password: input.password }));
  }

  const [created] = await tx
    .insert(memberships)
    .values({
      orgId: actor.orgId,
      userId,
      role: input.role,
      allStores: input.allStores,
      createdBy: actor.userId,
      updatedBy: actor.userId,
    })
    .returning({ id: memberships.id });
  const membershipId = created!.id;
  await writeStoreAccess(tx, membershipId, input);
  await recordAudit(tx, actor, {
    action: "member.create",
    entityType: "membership",
    entityId: membershipId,
    orgId: actor.orgId,
    storeId: null,
    summary: `${existing ? "Added existing account" : "Created account"} ${email} as ${input.role}`,
    after: {
      userId,
      email,
      role: input.role,
      allStores: input.allStores,
      storeIds: input.allStores ? [] : input.storeIds,
      existingAccount: Boolean(existing),
    },
  });
  return { membershipId, userId, existingAccount: Boolean(existing) };
}

/** Creates an account with a password, or adds an existing email to the organization. Counts against `users.max`. */
export async function createMember(actor: TenancyActor, input: MemberCreateInput): Promise<MemberCreated> {
  assertCan(actor, "org.users.manage");
  return onUniqueViolation({ rsl_uq_users_email: "A user with this email was just created. Try again." }, () =>
    withTransaction(actor, async (tx) => {
      await lockOrganization(tx, actor.orgId);
      return addMember(tx, actor, input);
    }),
  );
}

/** Changes role and store access. */
export async function updateMember(actor: TenancyActor, input: MemberUpdateInput): Promise<void> {
  assertCan(actor, "org.users.manage");
  await withTransaction(actor, async (tx) => {
    await lockOrganization(tx, actor.orgId);
    const member = await loadMember(tx, actor, input.membershipId);
    assertOwnerRule(actor, member.role === "owner" || input.role === "owner");
    assertAccessRules(input);
    await assertStoresInOrg(tx, actor.orgId, input.storeIds);
    if (member.role === "owner" && input.role !== "owner" && member.status === "active") {
      await assertAnotherOwner(tx, actor, member.id);
    }

    const before = { role: member.role, allStores: member.allStores, storeIds: await readStoreIds(tx, member.id) };
    await tx
      .update(memberships)
      .set({ role: input.role, allStores: input.allStores, updatedBy: actor.userId })
      .where(and(scopeOrg(memberships, actor), eq(memberships.id, member.id)));
    await writeStoreAccess(tx, member.id, input);
    const roleChange = member.role === input.role ? "" : `: ${member.role} to ${input.role}`;
    await recordAudit(tx, actor, {
      action: "member.update",
      entityType: "membership",
      entityId: member.id,
      orgId: actor.orgId,
      storeId: null,
      summary: `Updated access of ${member.email}${roleChange}`,
      before,
      after: { role: input.role, allStores: input.allStores, storeIds: input.allStores ? [] : input.storeIds },
    });
  });
}

/** Disables or reactivates a membership. The user account itself is not disabled. */
export async function setMemberStatus(actor: TenancyActor, input: MemberStatusInput): Promise<void> {
  assertCan(actor, "org.users.manage");
  await withTransaction(actor, async (tx) => {
    await lockOrganization(tx, actor.orgId);
    const member = await loadMember(tx, actor, input.membershipId);
    assertOwnerRule(actor, member.role === "owner");
    if (member.status === input.status) return;
    if (input.status === "active") await assertWithinLimit(tx, actor.orgId, "users.max");
    else if (member.role === "owner") await assertAnotherOwner(tx, actor, member.id);

    await tx
      .update(memberships)
      .set({ status: input.status, updatedBy: actor.userId })
      .where(and(scopeOrg(memberships, actor), eq(memberships.id, member.id)));
    await recordAudit(tx, actor, {
      action: input.status === "active" ? "member.reactivate" : "member.disable",
      entityType: "membership",
      entityId: member.id,
      orgId: actor.orgId,
      storeId: null,
      summary: `${input.status === "active" ? "Reactivated" : "Disabled"} ${member.email}`,
      before: { status: member.status },
      after: { status: input.status },
    });
  });
}

/** Sets a new password and revokes the user's sessions (and with them any unlock grants). */
export async function setMemberPassword(actor: TenancyActor, input: MemberPasswordInput): Promise<void> {
  assertCan(actor, "org.users.manage");
  await withTransaction(actor, async (tx) => {
    await lockOrganization(tx, actor.orgId);
    const member = await loadMember(tx, actor, input.membershipId);
    // Blocks concurrent memberships of this account (their foreign key locks the user row) until commit.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, member.userId)).for("update");
    const all = await tx
      .select({ orgId: memberships.orgId, role: memberships.role })
      .from(memberships)
      .where(eq(memberships.userId, member.userId));
    const denial = passwordSetDenial(actor, {
      userId: member.userId,
      platformRole: member.platformRole,
      memberships: all,
    });
    if (denial) throw new AppError("FORBIDDEN", denial);

    await getAuth().setPassword(tx, member.userId, input.password);
    await recordAudit(tx, actor, {
      action: "member.set_password",
      entityType: "user",
      entityId: member.userId,
      orgId: actor.orgId,
      storeId: null,
      summary: `Set a new password for ${member.email}`,
    });
  });
}
