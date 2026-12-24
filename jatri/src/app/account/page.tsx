"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { ChevronRight, LogOut, Settings2, UserRound, Wallet, Loader2, ShieldCheck } from "lucide-react";
import Nav from "@/shared/components/Nav";
import Footer from "@/shared/components/Footer";
import RiderPageHead from "@/features/rider/components/RiderPageHead";
import useSignInNavigation from "@/features/auth/useSignInNavigation";
import { useSignOut } from "@/shared/hooks/useSignOut";
import { getAccountDestinations, staffWorkspace, type AccountRole } from "@/lib/accountNavigation";

const icons = { profile: UserRound, wallet: Wallet, settings: Settings2 };

export default function AccountPage() {
  const { data: session, status } = useSession();
  const role = session?.user?.role as AccountRole;
  const authenticated = status === "authenticated";
  const openSignIn = useSignInNavigation();
  const { isSigningOut, signOutError, handleSignOut } = useSignOut();
  const destinations = getAccountDestinations(authenticated ? role : undefined);
  const workspace = authenticated ? staffWorkspace(role) : null;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)] text-[var(--text-primary)]">
      <Nav />
      <main tabIndex={-1} className="mx-auto w-full min-w-0 max-w-[48rem] flex-1 px-4 pb-16 pt-24 sm:px-7 sm:pt-28">
        <RiderPageHead section="Your Jaatri" title="Account" description={authenticated && (role === "admin" || role === "support") ? "Manage your profile and preferences." : "Manage your profile, wallet and preferences in one place."} />
        {status === "loading" ? <p role="status" className="mb-5 text-sm text-[var(--text-secondary)]">Loading account…</p> : authenticated ? (
          <div className="mb-5 flex min-w-0 items-center gap-3 rounded-xl bg-[var(--surface-subtle)] p-4">
            <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--action-bg)] font-semibold text-[var(--action-fg)]">
              {session?.user?.name?.trim().charAt(0).toUpperCase() || "J"}
            </span>
            <div className="min-w-0">
              <p className="break-words text-base font-semibold">{session?.user?.name || "Jaatri member"}</p>
              <p className="text-sm text-[var(--text-secondary)]">{role === "vendor" ? "Partner account" : role === "admin" ? "Administrator" : role === "support" ? "Support account" : "Rider account"}</p>
            </div>
          </div>
        ) : (
          <section className="mb-5 rounded-xl bg-[var(--surface-subtle)] p-4">
            <h2 className="font-semibold">Sign in to access your account</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">Your profile and wallet are available after sign-in. Device settings work without an account.</p>
            <button type="button" onClick={() => openSignIn("/account")} className="mt-3 min-h-11 rounded-lg bg-[var(--action-bg)] px-5 text-sm font-semibold text-[var(--action-fg)]">Sign in</button>
          </section>
        )}
        <nav aria-label="Account destinations" className="divide-y divide-[var(--border-default)] overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--surface-raised)]">
          {destinations.map(({ id, href, title, description }) => {
            const Icon = icons[id as keyof typeof icons];
            return <Link key={id} href={href} className="flex min-h-[4.5rem] items-center gap-3 px-4 py-3 hover:bg-[var(--surface-subtle)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)] sm:px-5">
              <Icon aria-hidden="true" size={23} className="shrink-0 text-[var(--text-secondary)]" />
              <span className="min-w-0 flex-1"><span className="block font-semibold">{title}</span><span className="mt-1 block text-sm text-[var(--text-secondary)]">{description}</span></span>
              <ChevronRight aria-hidden="true" size={19} className="shrink-0 text-[var(--text-secondary)]" />
            </Link>;
          })}
        </nav>
        {workspace && <Link href={workspace.href} className="mt-5 flex min-h-12 items-center gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-raised)] px-4 py-3 font-semibold focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"><ShieldCheck size={21} aria-hidden="true" />{workspace.title}<ChevronRight className="ml-auto" size={19} aria-hidden="true" /></Link>}
        {authenticated && (
          <div className="mt-6">
            <button type="button" onClick={handleSignOut} disabled={isSigningOut} className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-[var(--border-default)] px-4 text-left text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] disabled:opacity-50">
              {isSigningOut ? <Loader2 className="motion-safe:animate-spin" size={20} aria-hidden="true" /> : <LogOut size={20} aria-hidden="true" />}{isSigningOut ? "Signing out…" : "Sign out"}
            </button>
            {signOutError && <p role="alert" className="mt-2 text-sm text-[var(--text-secondary)]">{signOutError}</p>}
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
