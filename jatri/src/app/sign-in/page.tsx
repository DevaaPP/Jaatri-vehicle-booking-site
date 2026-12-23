import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { authDestination, safeAuthReturn } from "@/lib/authNavigation";
import AuthScreen from "@/features/auth/components/AuthScreen";

export const metadata: Metadata = {
  title: "Sign in | Jaatri",
  robots: { index: false, follow: false },
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ returnTo?: string | string[]; callbackUrl?: string | string[]; error?: string | string[] }> }) {
  const params = await searchParams;
  const returnTo = safeAuthReturn(typeof params.returnTo === "string" ? params.returnTo : typeof params.callbackUrl === "string" ? params.callbackUrl : null);
  const session = await auth();
  if (session?.user) redirect(authDestination(session.user.role, returnTo));
  return <AuthScreen returnTo={returnTo} authError={typeof params.error === "string" ? params.error : undefined} />;
}
