import { Link } from "react-router-dom";
import { AuthShell } from "@/components/auth/AuthShell";
import { authPrimaryBtn } from "@/components/auth/authStyles";
import { ACCOUNT_DISABLED_MESSAGE } from "@/lib/accountDisabled";

/**
 * Where a revoked login lands (BLOCO 200). By the time anyone sees this the server has
 * already ended the session, so there is nothing to sign out of here.
 */
export default function AccountDisabled() {
  return (
    <AuthShell title="Account disabled" subtitle="You no longer have access to PMSYSTEM.">
      <div className="space-y-5">
        <p className="text-sm text-muted-foreground">{ACCOUNT_DISABLED_MESSAGE}</p>
        <Link to="/login" className={authPrimaryBtn}>
          Back to sign in
        </Link>
      </div>
    </AuthShell>
  );
}
