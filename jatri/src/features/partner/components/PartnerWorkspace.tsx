"use client";

import { useTranslation } from "@/context/LanguageContext";
import { FlowSteps } from "@/shared/components/FlowSteps";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CalendarDays, Car, ClipboardList, LayoutGrid, Wallet, CircleHelp, Navigation, UserRound } from "lucide-react";

const workspaceLinks = [
  { title: "Overview", href: "/partners/dashboard", icon: LayoutGrid, key: "overview" },
  { title: "Requests", href: "/partner/pending-requests", icon: ClipboardList, key: "requests" },
  { title: "Active ride", href: "/partner/active-ride", icon: Navigation, key: "active" },
  { title: "Trips", href: "/partner/bookings", icon: CalendarDays, key: "trips" },
  { title: "Wallet", href: "/partner/wallet", icon: Wallet, key: "wallet" },
  { title: "Support", href: "/help/requests", icon: CircleHelp, key: "support" },
  { title: "Account", href: "/account", icon: UserRound, key: "account" },
] as const;

export const partnerAction = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[var(--action-bg)] px-4 text-sm font-semibold text-[var(--action-fg)] transition-colors hover:opacity-90 disabled:opacity-50";
export const partnerSecondaryAction = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--surface-raised)] px-4 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-subtle)]";

export function PartnerWorkspaceNav({ current }: { current: typeof workspaceLinks[number]["key"] }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t("driverHome.workspace", "Driver workspace")} className="border-b border-[var(--border-subtle)] bg-[var(--surface-raised)]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6 md:py-3">
        <Link href="/partners/dashboard" className="inline-flex min-h-11 w-fit items-center gap-2 rounded-lg pr-2 font-semibold text-[var(--text-primary)]">
          <span className="grid size-8 place-items-center rounded-lg bg-[var(--accent-mint)] text-[var(--midnight)]"><Car size={17} aria-hidden="true" /></span>
          Jaatri <span className="font-medium text-[var(--text-secondary)]">{t("driverHome.forDrivers", "for drivers")}</span>
        </Link>
        <div className="flex items-center gap-1 md:hidden">
          <Link href="/account" aria-label={t("nav.account", "Account")} className="grid size-11 place-items-center rounded-lg text-[var(--accent-ink)] hover:bg-[var(--surface-subtle)]"><UserRound size={21} aria-hidden="true" /></Link>
          <Link href="/help/requests" aria-label={t("driverHome.help", "Driver help centre")} className="grid size-11 place-items-center rounded-lg text-[var(--accent-ink)] hover:bg-[var(--surface-subtle)]"><CircleHelp size={21} aria-hidden="true" /></Link>
        </div>
        <div className="hidden flex-wrap items-center gap-1 md:flex">
          {workspaceLinks.map(({ title, href, icon: Icon, key }) => (
            <Link
              aria-current={key === current ? "page" : undefined}
              className={`flex min-h-11 items-center justify-center gap-2 border-b-2 px-1 text-xs whitespace-nowrap transition-colors sm:rounded-lg sm:border-0 sm:px-3 sm:text-sm ${key === current
                ? "border-[var(--accent-ink)] font-semibold text-[var(--text-primary)] sm:bg-[var(--surface-subtle)]"
                : "border-transparent font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"}`}
              key={key}
              href={href}
            >
              <Icon size={15} aria-hidden="true" className="hidden sm:block" />
              {t(({overview:"driverHome.overview",requests:"nav.requests",active:"nav.activeRide",trips:"driverHome.trips",wallet:"nav.wallet",support:"driverHome.support",account:"nav.account"})[key],title)}
            </Link>
          ))}
        </div>
      </div>
    </nav>
  );
}

export function PartnerPageTitle({ label, title, description, actions }: {
  label?: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-4 sm:mb-7 sm:flex-row sm:items-end sm:justify-between sm:pb-6">
      <div>
        {label && <p className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">{label}</p>}
        <h1 className="text-2xl leading-tight font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">{title}</h1>
        <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[var(--text-secondary)]">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 sm:shrink-0">{actions}</div>}
    </header>
  );
}

const setupSteps = ["Vehicle", "Documents", "Payouts"] as const;

export function PartnerSetupFrame({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <main className="min-h-screen bg-[var(--background)] px-4 py-5 text-[var(--text-primary)] sm:px-8 sm:py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3 sm:mb-6">
          <Link href="/partners/dashboard" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold">
            <span className="grid size-8 place-items-center rounded-lg bg-[var(--accent-mint)] text-[var(--midnight)]"><Car size={17} aria-hidden="true" /></span>
            Jaatri <span className="font-medium text-[var(--text-secondary)]">{t("driverHome.forDrivers", "for drivers")}</span>
          </Link>
          <Link href="/help/requests" className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:underline sm:text-sm">
            {t("driverHome.getHelp", "Get help")} <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-raised)] p-4 sm:p-8">
          {children}
        </div>
      </div>
    </main>
  );
}

export function PartnerSetupTitle({ step, title, description, onBack }: {
  step: 1 | 2 | 3;
  title: string;
  description: string;
  onBack: () => void;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className={partnerSecondaryAction}><ArrowLeft size={16} aria-hidden="true" /> Back</button>
        <p className="text-sm font-medium text-[var(--text-secondary)]">Step {step} of 3</p>
      </div>
      <div className="mt-5"><FlowSteps label="Driver setup progress" steps={setupSteps} current={step} /></div>
      <h1 className="mt-6 text-2xl leading-tight font-semibold tracking-[-0.035em] sm:text-3xl">{title}</h1>
      <p className="mt-2 max-w-lg text-sm leading-relaxed text-[var(--text-secondary)]">{description}</p>
    </>
  );
}
