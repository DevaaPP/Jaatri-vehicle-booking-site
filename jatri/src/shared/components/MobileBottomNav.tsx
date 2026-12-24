"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { CalendarDays, Car, ClipboardList, Compass, House, Navigation, UserRound, Wallet, type LucideIcon } from "lucide-react";
import { LocalizedText, useTranslation } from "@/context/LanguageContext";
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

// The selected destination remains authoritative to the committed route.
// Navigation intent receives its own immediate pending cue.
function matches(tab: Tab, path: string) {
  return tab.key === "account" ? isAccountDestination(path) :
    (tab.active || [tab.href.split("?")[0]]).includes(path);
}

export default function MobileBottomNav() {
  const pathname = usePathname();
  const user = useSelector((state: RootState) => state.user.userData);
  const { data: session, status } = useSession();
  if (!pathname || !showsMobileBottomNav(pathname)) return null;

  // Only a confirmed session can unlock private tabs.
  const authenticated = status === "authenticated" && Boolean(session?.user);
  const partner = authenticated && ((user || session?.user)?.role === "vendor" || /^\/partners?(?:\/|$)/.test(pathname));
  const tabs = !authenticated ? guestTabs : partner ? partnerTabs : riderTabs;
  return <BottomPill key={!authenticated ? "guest" : partner ? "partner" : "rider"}
    tabs={tabs} pathname={pathname} authenticated={authenticated} partner={partner} />;
}

function BottomPill({ tabs, pathname, authenticated, partner }: {
  tabs: Tab[]; pathname: string; authenticated: boolean; partner: boolean;
}) {
  const { t } = useTranslation();
  const navRef = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(0);
  const [intent, setIntent] = useState<string | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const current = tabs.findIndex(tab => matches(tab, pathname));
  const pending = intent ? tabs.findIndex(tab => tab.key === intent) : -1;
  // Do not let a pending route impersonate the page that is actually visible.
  // The indicator glides on route commit; a separate pending cue acknowledges taps.
  const selected = current;

  useLayoutEffect(() => {
    const node = navRef.current;
    if (!node) return;
    const measure = () => setWidth(node.getBoundingClientRect().width);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Reconcile the visual choice in the same render as the route commit.
  // The guarded state adjustment avoids an extra effect-driven render.
  if (intent && pending === current && current >= 0) setIntent(null);

  useEffect(() => {
    const reset = () => {
      if (timeout.current) clearTimeout(timeout.current);
      setIntent(null);
    };
    window.addEventListener("popstate", reset);
    return () => {
      window.removeEventListener("popstate", reset);
      if (timeout.current) clearTimeout(timeout.current);
    };
  }, []);

  const select = (key: string) => {
    if (timeout.current) clearTimeout(timeout.current);
    setIntent(key);
    // If navigation is interrupted or fails, restore the committed selection.
    timeout.current = setTimeout(() => setIntent(null), 3000);
  };

  const path = width >= 220 ? sculptedPillPath(width) : "";
  const variables = {
    "--tab-count": tabs.length,
    "--selected-index": Math.max(selected, 0),
    ...(path ? { "--pill-clip": `path("${path}")` } : {}),
  } as CSSProperties;

  return <>
    <div aria-hidden className="pointer-events-none h-[var(--mobile-tab-bar-clearance)] w-full shrink-0 md:hidden" />
    <nav ref={navRef}
      aria-label={partner ? t("nav.partnerMobileNavigation", "Partner mobile navigation") : t("nav.mobileNavigation", "Mobile navigation")}
      className={`${styles.pill} fixed inset-x-2 z-40 mx-auto text-[var(--text-primary)] md:hidden ${authenticated ? "max-w-lg" : "max-w-sm"}`}
      style={variables}
    >
      <div aria-hidden="true" className={styles.glass} />
      {path && <svg aria-hidden="true" className={styles.outline} width={width} height="84" viewBox={`0 0 ${width} 84`}>
        <path d={path} fill="none" />
      </svg>}
      <div aria-hidden="true" className={styles.selection} data-visible={selected >= 0} />
      <div className={`${styles.tabs} grid ${authenticated ? "grid-cols-5" : "grid-cols-3"}`}>
        {tabs.map(({ href, label, key, Icon }, index) => {
          const mainAction = key === "book" || key === "activeRide";
          return <Link href={href} key={href} aria-current={index === current ? pathname === href.split("?")[0] ? "page" : "location" : undefined}
            onNavigate={() => select(key)}
            data-selected={index === selected}
            data-pending={index === pending && pending !== current}
            aria-busy={index === pending && pending !== current ? true : undefined}
            className={`${styles.tab} ${mainAction ? styles.mainTab : ""} rounded-full text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]`}
          >
            {mainAction ? <span className={`${styles.mainAction} bg-[var(--action-bg)] text-[var(--action-fg)]`}>
              <span className={styles.icon}><Icon size={23} strokeWidth={index === selected ? 2.5 : 2} aria-hidden /></span>
              <span className={styles.label}><LocalizedText id={`nav.${key}`} fallback={label} /></span>
            </span> : <>
              <span className={styles.icon}><Icon size={21} strokeWidth={index === selected ? 2.5 : 1.9} aria-hidden /></span>
              <span className={styles.label}><LocalizedText id={`nav.${key}`} fallback={label} /></span>
            </>}
          </Link>;
        })}
      </div>
      <span className="sr-only" role="status">{pending >= 0 && pending !== current ? t("nav.opening", "Opening {tab}…").replace("{tab}", t(`nav.${tabs[pending].key}`, tabs[pending].label)) : ""}</span>
    </nav>
  </>;
}

// One continuous outline, with tangentially rounded shoulders rising toward
// the central action. The curve has fixed pixel dimensions at every width.
export function sculptedPillPath(width: number) {
  const c = width / 2;
  return `M 32.5 20 H ${c - 43} C ${c - 35} 20 ${c - 37} 1 ${c} 1 C ${c + 37} 1 ${c + 35} 20 ${c + 43} 20 H ${width - 32.5} A 31.5 31.5 0 0 1 ${width - 32.5} 83 H 32.5 A 31.5 31.5 0 0 1 32.5 20 Z`;
}
