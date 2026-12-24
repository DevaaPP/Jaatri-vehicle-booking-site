"use client";

import { useTranslation } from "@/context/LanguageContext";
import { useSession } from "next-auth/react";
import Nav from "@/shared/components/Nav";
import AccountScreen from "@/features/rider/components/AccountScreen";
import useSignInNavigation from "@/features/auth/useSignInNavigation";
import { useSignOut } from "@/shared/hooks/useSignOut";
import type { AccountRole } from "@/lib/accountNavigation";

export default function AccountPage() {
  const { data: session, status } = useSession();
  const { t } = useTranslation();
  const openSignIn = useSignInNavigation();
  const { isSigningOut, signOutError, handleSignOut } = useSignOut();

  return (
    <div className="flex min-w-0 flex-1 flex-col bg-[var(--surface-raised)] text-[var(--text-primary)] dark:bg-[var(--background)]">
      <Nav mobileTitle={t("nav.account", "Account")} />
      <AccountScreen status={status} name={session?.user?.name} accountId={session?.user?.id} role={session?.user?.role as AccountRole}
        onSignIn={() => openSignIn("/account")} onSignOut={handleSignOut}
        isSigningOut={isSigningOut} signOutError={signOutError} />
    </div>
  );
}
