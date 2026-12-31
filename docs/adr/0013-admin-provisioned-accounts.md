# ADR-0013: Admin-provisioned accounts, no email in v1

- **Status:** Accepted (account linking and super admin rules added in the P01 review, 2026-12-31)
- **Date:** 2026-12-31
- **Related:** [Spec 05 §1](../spec/05-auth-tenancy-rbac.md#1-authentication), [ADR-0005](0005-auth-better-auth-behind-adapter.md), [ADR-0012](0012-restricted-entry-visibility.md)

## Context
The owner does not want the app to send email for now. Users are onboarded directly through the admin screens. Google is
the likely email provider later.

## Decision
- v1 sends no email and builds no email adapter, invitations, or forgot-password flow.
- The platform super admin, or an org owner/admin, creates the account and sets the password. No forced change.
- Users can change their own password. Admins can set a new one, which revokes sessions and unlock grants.
- Only the super admin can set the password of an account that is an owner in any org. Org owner/admin can set passwords
  only for non-owners whose **only** membership is in their org.
- Replacing an owner PIN needs the current PIN. Only the super admin can clear a forgotten PIN.
- **An existing account gains an organization or the super admin role only with a new password**, because someone else may
  still know the old one. Only the super admin can add an existing account to another organization; the new password is
  set in the same transaction, which signs the user out everywhere. The name is unchanged and a disabled account is
  refused. Promotion to super admin sets a new password the same way.
- Nobody sets their own password on admin screens (that needs the current password). The super admin's own account is
  therefore added to an organization without a password change.

## Alternatives considered
| Option | Why not |
|---|---|
| Invitations with a copyable link | Owner prefers direct onboarding |
| Temporary password with forced change | Owner prefers to set the password without a forced change |

## Consequences
+ No email vendor, domain verification, or token pages in v1.
− Admins know the passwords they set. An admin who sets an owner's password could log in as them and enrol their first PIN.
  All password sets are audited. Owners should change their password before enrolling a PIN.
− Org owners and admins cannot add someone who already has an account; they ask the platform administrator.
− **Known gap:** an admin who set a member's password still knows it if an owner later promotes that member to owner.
  The member should change their password first.
− Adding email later (backlog) adds `src/core/email/`, invitations and self-service reset without changing the tenancy model.
