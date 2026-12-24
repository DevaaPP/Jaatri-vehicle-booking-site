"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Car, ClipboardList, Compass, House, Navigation, UserRound, Wallet, type LucideIcon } from "lucide-react";
import { LocalizedText } from "@/context/LanguageContext";
import { useSelector } from "react-redux";
import type { RootState } from "@/redux/store";
import { useSession } from "next-auth/react";
import { isAccountDestination, showsMobileBottomNav } from "@/lib/accountNavigation";
import styles from "./mobile-bottom-nav.module.css";

type Tab = { href: string; label: string; key: string; Icon: LucideIcon; active?: string[] };
const riderTabs: Tab[] = [
  { href: "/", label: "Home", key: "home", Icon: House },
  { href: "/explore", label: "Explore", key: "explore", Icon: Compass, active: ["/explore", "/fleet", "/search"] },
  { href: "/book?fresh=true", label: "Book", key: "book", Icon: Car },
  { href: "/bookings", label: "Bookings", key: "bookings", Icon: CalendarDays },
  { href: "/account", label: "Account", key: "account", Icon: UserRound },
];
const guestTabs = riderTabs.filter(({ key }) => key === "explore" || key === "book");
const partnerTabs: Tab[] = [
  { href: "/partners/dashboard", label: "Dashboard", key: "dashboard", Icon: House, active: ["/partners/dashboard", "/partner/dashboard", "/partner"] },
  { href: "/partner/pending-requests", label: "Requests", key: "requests", Icon: ClipboardList },
  { href: "/partner/active-ride", label: "Active ride", key: "activeRide", Icon: Navigation },
  { href: "/partner/bookings", label: "Bookings", key: "bookings", Icon: CalendarDays },
  { href: "/partner/wallet", label: "Wallet", key: "wallet", Icon: Wallet },
];

export default function MobileBottomNav() {
  const pathname = usePathname();
  const user = useSelector((state: RootState) => state.user.userData);
  const { data: session, status } = useSession();
  if (!pathname || !showsMobileBottomNav(pathname)) return null;

  // Only a confirmed session can unlock private tabs. Redux may still contain
  // the previous account while sign-out or session hydration is in progress.
  const authenticated = status === "authenticated" && Boolean(session?.user);
  const partner = authenticated && ((user || session?.user)?.role === "vendor" || /^\/partners?(?:\/|$)/.test(pathname));
  const tabs = !authenticated ? guestTabs : partner ? partnerTabs : riderTabs;
  return <>
    <div aria-hidden className="pointer-events-none h-[var(--mobile-tab-bar-clearance)] w-full shrink-0 md:hidden" />
    <nav
      aria-label={partner ? "Partner mobile navigation" : "Mobile navigation"}
      className={`${styles.pill} fixed inset-x-2 z-40 mx-auto rounded-full border border-[var(--border-default)] px-2 py-1 text-[var(--text-primary)] md:hidden ${authenticated ? "max-w-lg" : "max-w-sm"}`}
    >
      <div className={`mx-auto grid min-h-15 items-stretch gap-1 ${authenticated ? "grid-cols-5" : "grid-cols-2"}`}>
        {tabs.map(({ href, label, key, Icon, active }) => {
          const current = key === "account" ? isAccountDestination(pathname) : (active || [href]).includes(pathname);
          const mainAction = key === "activeRide";
          const homeBook = key === "book" && pathname === "/";
          return <Link href={href} key={href} aria-current={current ? pathname === href ? "page" : "location" : undefined}
            className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-full px-0.5 text-center text-[11px] leading-tight focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)] ${current ? "font-bold text-[var(--text-primary)]" : "font-semibold text-[var(--text-muted)]"}`}
          >
            <span className={`flex items-center justify-center ${homeBook ? "h-9 w-9 rounded-full bg-[var(--action-bg)] text-[var(--action-fg)]" : "h-7 w-10 rounded-full"} ${!homeBook && mainAction ? "bg-[var(--action-bg)] text-[var(--action-fg)]" : current ? "bg-[var(--surface-subtle)] text-[var(--text-primary)]" : ""}`}>
              <Icon size={19} strokeWidth={current ? 2.35 : 1.8} aria-hidden />
            </span>
            <LocalizedText id={`nav.${key}`} fallback={label} />
          </Link>;
        })}
      </div>
    </nav>
  </>;
}
