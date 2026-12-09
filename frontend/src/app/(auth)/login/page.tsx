import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { LoginForm } from "@/features/auth/login-form";
import { getSession, getSetupStatus } from "@/lib/api/server";
import { SESSION_EXPIRED_PARAM } from "@/lib/session-expired";
import { safeNextPath } from "@/lib/safe-next";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const nextPath = safeNextPath(params.next);
  const sessionExpired = params[SESSION_EXPIRED_PARAM] !== undefined;
  const [session, setup] = await Promise.all([getSession(), getSetupStatus()]);

  // Based on a validated session, never on cookie presence: a stale cookie
  // would otherwise bounce between /login and /dashboard. Skipped when the
  // API already rejected the session, since bouncing back would loop.
  if (session.status === "authenticated" && !sessionExpired) {
    redirect(nextPath);
  }
  if (setup && !setup.initialized) {
    redirect("/init");
  }
  return (
    <LoginForm
      nextPath={nextPath}
      serviceAvailable={setup !== null}
      sessionExpired={sessionExpired}
    />
  );
}
