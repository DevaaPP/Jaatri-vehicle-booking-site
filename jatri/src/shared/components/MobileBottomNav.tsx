"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { CalendarDays, Car, ClipboardList, Compass, House, Navigation, UserRound, Wallet, type LucideIcon } from "lucide-react";
import { LocalizedText } from "@/context/LanguageContext";
import { useSelector } from "react-redux";
import type { RootState } from "@/redux/store";
import { useSession } from "next-auth/react";
import { isAccountDestination, showsMobileBottomNav } from "@/lib/accountNavigation";
import styles from "./mobile-bottom-nav.module.css";

type Tab = { href: string; label: string; key: string; Icon: LucideIcon; active?: string[] };
const homeTab: Tab = { href: "/", label: "Home", key: "home", Icon: House };
const exploreTab: Tab = { href: "/explore", label: "Explore", key: "explore", Icon: Compass, active: ["/explore", "/fleet", "/search"] };
const bookTab: Tab = { href: "/book?fresh=true", label: "Book", key: "book", Icon: Car };
const riderTabs: Tab[] = [
  homeTab,
  exploreTab,
  bookTab,
  { href: "/bookings", label: "Bookings", key: "bookings", Icon: CalendarDays },
  { href: "/account", label: "Account", key: "account", Icon: UserRound },
];
const guestTabs: Tab[] = [homeTab, bookTab, exploreTab];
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
  const reduceMotion = useReducedMotion();
  if (!pathname || !showsMobileBottomNav(pathname)) return null;

  // Only a confirmed session can unlock private tabs. Redux may still contain
  // the previous account while sign-out or session hydration is in progress.
  const authenticated = status === "authenticated" && Boolean(session?.user);
  const partner = authenticated && ((user || session?.user)?.role === "vendor" || /^\/partners?(?:\/|$)/.test(pathname));
  const tabs = !authenticated ? guestTabs : partner ? partnerTabs : riderTabs;
  const selectionId = !authenticated ? "guest-tab-selection" : partner ? "driver-tab-selection" : "rider-tab-selection";
  return <>
    <div aria-hidden className="pointer-events-none h-[var(--mobile-tab-bar-clearance)] w-full shrink-0 md:hidden" />
    <nav
      aria-label={partner ? "Partner mobile navigation" : "Mobile navigation"}
      className={`${styles.pill} fixed inset-x-2 z-40 mx-auto rounded-full border border-[var(--border-default)] px-2 py-1 text-[var(--text-primary)] md:hidden ${authenticated ? "max-w-lg" : "max-w-sm"}`}
    >
      <div className={`mx-auto grid min-h-15 items-stretch gap-1 ${authenticated ? "grid-cols-5" : "grid-cols-3"}`}>
        {tabs.map(({ href, label, key, Icon, active }) => {
          const current = key === "account" ? isAccountDestination(pathname) : (active || [href]).includes(pathname);
          const bookAction = key === "book";
          const mainAction = bookAction || key === "activeRide";
          return <Link href={href} key={href} aria-current={current ? pathname === href ? "page" : "location" : undefined}
            className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-full px-0.5 text-center text-[11px] leading-tight focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)] text-[var(--text-primary)] motion-safe:transition-transform motion-safe:duration-150 motion-safe:active:scale-95 ${current ? "font-bold" : "font-semibold"}`}
          >
            <span className={`relative flex items-center justify-center rounded-full ${bookAction ? "size-11" : "h-7 w-10"} ${mainAction ? "bg-[var(--action-bg)] text-[var(--action-fg)]" : ""}`}>
              {current && !mainAction && (reduceMotion
                ? <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full bg-[var(--surface-subtle)]" />
                : <motion.span aria-hidden="true" layoutId={selectionId} initial={false}
                    transition={{ layout: { type: "spring", stiffness: 500, damping: 42, mass: 0.7 } }}
                    className="pointer-events-none absolute inset-0 rounded-full bg-[var(--surface-subtle)]" />)}
              <Icon className="relative z-10" size={bookAction ? 23 : 19} strokeWidth={current ? 2.35 : 1.8} aria-hidden />
            </span>
            <LocalizedText id={`nav.${key}`} fallback={label} />
          </Link>;
        })}
      </div>
    </nav>
  </>;
}
