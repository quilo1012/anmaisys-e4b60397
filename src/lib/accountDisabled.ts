/**
 * A login the server has switched off (BLOCO 200): the employee left, or the Users
 * screen deactivated it.
 *
 * The server is what refuses it. Sign-in answers "User is banned", every API request
 * answers 42501 with `ACCOUNT_DISABLED`, and the sessions are gone. This file is only
 * how the app recognises those answers, so a tab that was already open leaves for the
 * account-disabled page instead of showing broken screens.
 */

export const ACCOUNT_DISABLED_PATH = "/account-disabled";
export const ACCOUNT_DISABLED_EVENT = "an:account-disabled";

export const ACCOUNT_DISABLED_MESSAGE =
  "This account has been disabled, so the password is not the problem. "
  + "If you still work here, ask your supervisor to put you back on the active list.";

function textOf(error: unknown): string {
  if (!error) return "";
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (typeof error === "object") {
    const e = error as { message?: unknown; code?: unknown };
    return `${typeof e.message === "string" ? e.message : ""} ${typeof e.code === "string" ? e.code : ""}`;
  }
  return "";
}

/** The API's refusal of a revoked login (the pre-request hook). */
export function isAccountDisabledError(error: unknown): boolean {
  return textOf(error).includes("ACCOUNT_DISABLED");
}

/** Supabase Auth's refusal of a banned user at sign-in or refresh. */
export function isBannedSignInError(error: unknown): boolean {
  const m = textOf(error).toLowerCase();
  return m.includes("user is banned") || m.includes("user_banned");
}

let announced = false;

/** Tells AuthContext once; any later refusal in the same page load is the same news. */
export function announceAccountDisabled(error: unknown): boolean {
  if (!isAccountDisabledError(error)) return false;
  if (announced || typeof window === "undefined") return true;
  announced = true;
  window.dispatchEvent(new Event(ACCOUNT_DISABLED_EVENT));
  return true;
}

/** For tests. */
export function resetAccountDisabledAnnouncement() {
  announced = false;
}
