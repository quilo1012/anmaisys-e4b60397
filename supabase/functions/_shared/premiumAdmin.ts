/**
 * Admin Premium (owner's decision, 18/12/2026).
 *
 * An Admin Premium is an `admin` account that is also in `public.app_owner` — the role
 * stays `admin` so the ~320 database rules that ask for 'admin' keep working. What only
 * Admin Premium may do with accounts lives here, so create-user, update-user and
 * delete-user read one rule. See 20261218220000_admin_premium_is_the_owner.sql.
 *
 * Imports nothing, so vitest can import it for real.
 */

export const PREMIUM_ONLY_MESSAGE =
  "Only an Admin Premium can create, change or delete an Admin account, or make someone an Admin";

/**
 * Whether this change to an account needs Admin Premium.
 *
 * - giving the `admin` role to somebody who is not already an admin;
 * - changing or deleting ANOTHER admin's account (name, email, password, role, status).
 *
 * An admin may still edit their own account, except to make it something else and back:
 * changing one's own role away from admin is allowed (it only gives power away).
 */
export function needsPremium(opts: {
  callerId: string;
  targetId: string | null;
  targetRole: string | null | undefined;
  newRole?: string | null;
}): boolean {
  const { callerId, targetId, targetRole, newRole } = opts;
  if (newRole === "admin" && targetRole !== "admin") return true;
  if (targetRole === "admin" && targetId !== null && targetId !== callerId) return true;
  return false;
}
