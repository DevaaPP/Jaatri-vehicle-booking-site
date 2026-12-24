import Link from "next/link";
import RiderRatingCard from "./RiderRatingCard";
import { useTranslation } from "@/context/LanguageContext";
import {
  ChevronRight, Gift, GraduationCap, Headphones, Loader2, LogOut,
  Settings2, ShieldCheck, Wallet, type LucideIcon,
} from "lucide-react";
import { getAccountDestinations, staffWorkspace, type AccountRole } from "@/lib/accountNavigation";

type Props = {
  status: "loading" | "authenticated" | "unauthenticated";
  name?: string | null;
  accountId?: string | null;
  role?: AccountRole;
  onSignIn: () => void;
  onSignOut: () => void;
  isSigningOut: boolean;
  signOutError: string;
};

type Action = { href: string; title: string; icon: LucideIcon };
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]";
const feedback = "motion-safe:transition-colors motion-safe:duration-150 active:bg-[var(--surface-subtle)]";

function Shortcut({ href, title, icon: Icon }: Action) {
  return (
    <Link href={href} className={`flex min-h-[5.25rem] min-w-0 flex-col items-start justify-center gap-2.5 rounded-2xl bg-[var(--surface)] px-4 py-3 hover:bg-[var(--surface-subtle)] ${focus} ${feedback}`}>
      <Icon size={25} strokeWidth={1.9} aria-hidden="true" className="shrink-0 text-[var(--accent-ink)]" />
      <span className="min-w-0 break-words text-sm font-semibold leading-snug">{title}</span>
    </Link>
  );
}

function BenefitRow({ href, title, detail, icon: Icon }: Action & { detail: string }) {
  return (
    <Link href={href} className={`flex min-h-[4.75rem] min-w-0 items-center gap-3.5 rounded-xl py-3 hover:bg-[var(--surface)] ${focus} ${feedback}`}>
      <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-[var(--surface-subtle)] text-[var(--accent-ink)]">
        <Icon size={24} strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block break-words font-semibold leading-snug">{title}</span>
        <span className="mt-1 block text-sm leading-snug text-[var(--text-secondary)]">{detail}</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" className="shrink-0 text-[var(--text-muted)]" />
    </Link>
  );
}

/** A navigation hub, not another profile, booking or settings editor. */
export default function AccountScreen({ status, name, accountId, role, onSignIn, onSignOut, isSigningOut, signOutError }: Props) {
  const { t } = useTranslation();
  const authenticated = status === "authenticated";
  const actualRole = authenticated ? role : undefined;
  const staff = staffWorkspace(actualRole);
  const wallet = getAccountDestinations(actualRole).find(item => item.id === "wallet");
  const isRider = authenticated && actualRole === "user";
  const displayName = name?.trim() || t("accountHub.member", "Jaatri member");
  const accountLabel = actualRole === "vendor" ? t("accountHub.partner", "Partner account") : actualRole === "admin" ? t("accountHub.admin", "Administrator") : actualRole === "support" ? t("accountHub.support", "Support account") : t("accountHub.rider", "Rider account");
  const actions: Action[] = [
    ...(authenticated && wallet ? [{ href: wallet.href, title: actualRole === "vendor" ? t("nav.walletEarnings", wallet.title) : t("nav.wallet", wallet.title), icon: Wallet }] : []),
    { href: authenticated && (actualRole === "user" || actualRole === "vendor") ? "/help/requests" : "/contact", title: t("accountHub.helpCentre", "Help centre"), icon: Headphones },
    { href: "/safety", title: t("accountHub.safety", "Safety"), icon: ShieldCheck },
    { href: "/settings", title: t("accountHub.settings", "Settings"), icon: Settings2 },
  ];

  return (
    <main tabIndex={-1} className="mx-auto w-full min-w-0 max-w-[47rem] flex-1 px-4 pb-6 pt-[4.75rem] sm:px-7 md:pb-10 md:pt-28">
      <h1 className="sr-only md:not-sr-only md:mb-6 md:text-[2rem] md:font-bold md:tracking-tight">{t("nav.account", "Account")}</h1>
      {status === "loading" ? (
        <div role="status" className="flex min-h-[7rem] items-center gap-3 rounded-2xl bg-[var(--surface)] p-5 text-sm font-medium">
          <Loader2 aria-hidden="true" size={21} className="motion-safe:animate-spin" /> {t("accountHub.loading", "Loading account…")}
        </div>
      ) : authenticated ? (
        <Link href="/profile" aria-label={t("accountHub.viewProfileFor", "View profile for {name}").replace("{name}", displayName)} className={`group flex min-h-[8rem] min-w-0 items-center gap-4 rounded-[20px] bg-[var(--midnight)] p-5 text-[var(--ice)] dark:bg-[var(--surface-subtle)] sm:p-6 ${focus}`}>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[.12em] text-[var(--accent-mint)]">{accountLabel}</p>
            <p className="mt-1.5 break-words text-[clamp(1.25rem,5.5vw,1.85rem)] font-bold leading-tight tracking-tight">{displayName}</p>
            <span className="mt-2.5 inline-flex items-center gap-1.5 text-sm font-medium">{t("accountHub.viewProfile", "View profile")} <ChevronRight size={16} aria-hidden="true" /></span>
          </div>
          <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-full bg-[var(--accent-mint)] text-xl font-bold text-[var(--midnight)] sm:size-16">
            {[...displayName][0]?.toLocaleUpperCase() || "J"}
          </span>
        </Link>
      ) : (
        <section className="rounded-[20px] bg-[var(--midnight)] p-5 text-[var(--ice)] dark:bg-[var(--surface-subtle)] sm:p-6">
          <h2 className="text-xl font-bold">{t("accountHub.login", "Sign in to access your account")}</h2>
          <p className="mt-2 max-w-[42ch] text-sm leading-relaxed">{t("accountHub.loginDescription", "Manage your profile, ride balance and rewards. Device settings are available without signing in.")}</p>
          <button type="button" onClick={onSignIn} className={`mt-4 min-h-11 rounded-xl bg-[var(--accent-mint)] px-5 font-bold text-[var(--midnight)] ${focus}`}>{t("accountHub.signIn", "Sign in")}</button>
        </section>
      )}
      {isRider && accountId && <RiderRatingCard key={accountId} accountId={accountId} />}
      <section aria-labelledby="account-quick-heading" className="mt-6">
        <h2 id="account-quick-heading" className="mb-3 text-lg font-bold tracking-tight">{t("accountHub.quickActions", "Quick actions")}</h2>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
          {actions.map(action => <Shortcut key={action.href} {...action} />)}
        </div>
      </section>
      {staff && (
        <section className="mt-6" aria-labelledby="account-workspace-heading">
          <h2 id="account-workspace-heading" className="mb-2 text-lg font-bold">{t("accountHub.workspace", "Your workspace")}</h2>
          <BenefitRow href={staff.href} title={actualRole === "admin" ? t("accountHub.adminDashboard", staff.title) : t("accountHub.supportWorkspace", staff.title)} detail={t("accountHub.openDashboard", "Open your work dashboard")} icon={ShieldCheck} />
        </section>
      )}
      {isRider && (
        <section aria-labelledby="account-benefits-heading" className="mt-7">
          <h2 id="account-benefits-heading" className="mb-1 text-lg font-bold tracking-tight">{t("accountHub.benefits", "Benefits & rewards")}</h2>
          <div className="divide-y divide-[var(--border-subtle)]">
            <BenefitRow href="/referral" title={t("accountHub.refer", "Refer & earn")} detail={t("accountHub.referDetail", "Invite friends and track your rewards")} icon={Gift} />
            <BenefitRow href="/profile/student-verification" title={t("accountHub.student", "Student benefits")} detail={t("accountHub.studentDetail", "Check eligibility and verify your student ID")} icon={GraduationCap} />
          </div>
        </section>
      )}
      <section aria-labelledby="account-information-heading" className="mt-6 border-t border-[var(--border-subtle)] pt-4">
        <h2 id="account-information-heading" className="sr-only">{t("accountHub.legal", "Legal and account information")}</h2>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link href="/privacy" className={`inline-flex min-h-11 items-center gap-1 text-sm font-medium text-[var(--text-secondary)] ${focus}`}>{t("accountHub.privacy", "Privacy")}</Link>
          <Link href="/terms" className={`inline-flex min-h-11 items-center gap-1 text-sm font-medium text-[var(--text-secondary)] ${focus}`}>{t("accountHub.terms", "Terms")}</Link>
          <Link href="/cookies" className={`inline-flex min-h-11 items-center gap-1 text-sm font-medium text-[var(--text-secondary)] ${focus}`}>{t("accountHub.cookies", "Cookies")}</Link>
        </div>
        {authenticated && (
          <>
            <button type="button" onClick={onSignOut} disabled={isSigningOut} aria-busy={isSigningOut}
              className={`mt-1 flex min-h-12 w-full items-center gap-2.5 rounded-xl px-1 text-left text-sm font-semibold text-[var(--accent-vermilion)] hover:underline disabled:opacity-65 ${focus}`}>
              {isSigningOut ? <Loader2 size={20} aria-hidden="true" className="motion-safe:animate-spin" /> : <LogOut size={20} aria-hidden="true" />}
              {isSigningOut ? t("accountHub.signingOut", "Signing out…") : t("accountHub.signOut", "Sign out")}
            </button>
            {signOutError && <p role="alert" className="mt-1 text-sm text-[var(--text-secondary)]">{signOutError}</p>}
          </>
        )}
      </section>
    </main>
  );
}
