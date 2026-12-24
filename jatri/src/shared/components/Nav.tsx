"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, useId } from "react";
import { usePathname } from "next/navigation";
import {
  Menu, X, ChevronRight, ShieldCheck, Wallet, ArrowRight, HelpCircle,
  UserRound, Car, Compass, House, CalendarDays, Navigation, ClipboardList,
  type LucideIcon,
} from "lucide-react";
import useSignInNavigation from "@/features/auth/useSignInNavigation";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/redux/store";
import { useSession } from "next-auth/react";
import { setUserData } from "@/redux/userSlice";
import axios from "axios";
import AccessibleDialog from "./AccessibleDialog";
import { LocalizedText } from "@/context/LanguageContext";
import { showsMobileBottomNav, staffWorkspace, type AccountRole } from "@/lib/accountNavigation";

const NAV_ITEMS = ["Home", "Bookings", "Fleet", "FAQ", "Contact"];
const NAV_ROUTES: Record<string, string> = {
  Home: "/",
  Bookings: "/bookings",
  Fleet: "/fleet",
  FAQ: "/faq",
  Contact: "/contact",
};
const NAV_KEYS: Record<string, string> = {
  Home: "nav.home",
  Bookings: "nav.bookings",
  Fleet: "nav.fleet",
  FAQ: "nav.faq",
  Contact: "nav.contact",
};

export default function Nav({ user: propUser, mobileTitle }: { user?: any; mobileTitle?: string } = {}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const openSignIn = useSignInNavigation();
  useEffect(() => {
    const handleOpenAuth = () => openSignIn();
    window.addEventListener("open-auth-modal", handleOpenAuth);
    return () => window.removeEventListener("open-auth-modal", handleOpenAuth);
  }, [openSignIn]);
  const drawerId = useId();
  const drawerTitleId = useId();

  const [pendingCount, setPendingCount] = useState(0);
  const [activeCount, setActiveCount] = useState(0);
  const [passengerActiveRide, setPassengerActiveRide] = useState<any | null>(null);

  const pathname = usePathname();

  const dispatch = useDispatch<AppDispatch>();
  const { userData } = useSelector((state: RootState) => state.user);
  const { data: session, status } = useSession();

  const currentUser = userData || propUser || (status === "authenticated" ? session?.user : null);
  const isVendorRoute = /^\/partners?(?:\/|$)/.test(pathname ?? "");
  const partner = currentUser?.role === "vendor" || isVendorRoute;
  const workspace = staffWorkspace(currentUser?.role as AccountRole);
  const bottomNavigationVisible = showsMobileBottomNav(pathname);
  const primaryDrawerClass = bottomNavigationVisible ? "hidden md:grid gap-1" : "grid gap-1";
  const accountShortcutClass = !partner && bottomNavigationVisible ? "hidden md:block" : "block";

  useEffect(() => {
    if (propUser && !userData) {
      dispatch(setUserData(propUser));
    }
  }, [propUser, userData, dispatch]);

  /* Fetch vendor counts */
  useEffect(() => {
    if (currentUser?.role !== "vendor" && !isVendorRoute) return;

    const fetchCounts = async () => {
      try {
        const res = await axios.get("/api/partner/bookings/counts", {
          headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
        });
        setPendingCount(res.data.pending || 0);
        setActiveCount(res.data.active || 0);
      } catch {}
    };

    fetchCounts();
  }, [currentUser?.role, isVendorRoute]);

  /* Fetch passenger active ride */
  useEffect(() => {
    let isMounted = true;

    if (!currentUser || ["vendor", "admin", "support"].includes(currentUser.role ?? "") || isVendorRoute) {
      Promise.resolve().then(() => {
        if (isMounted) setPassengerActiveRide(null);
      });
      return () => {
        isMounted = false;
      };
    }

    const checkActive = async () => {
      try {
        const res = await axios.get("/api/booking/my-active", {
          headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
        });
        if (!isMounted) return;
        if (res.data?.booking) {
          setPassengerActiveRide(res.data.booking);
        } else {
          setPassengerActiveRide(null);
        }
      } catch {
        if (isMounted) setPassengerActiveRide(null);
      }
    };

    checkActive();
    const interval = setInterval(checkActive, 15000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [currentUser, isVendorRoute]);

  /* Close menus on route change */
  useEffect(() => {
    Promise.resolve().then(() => {
      setMenuOpen(false);

    });
  }, [pathname]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    const closeDrawer = () => { if (desktop.matches) setMenuOpen(false); };
    desktop.addEventListener("change", closeDrawer);
    return () => desktop.removeEventListener("change", closeDrawer);
  }, []);

  /* Desktop navigation items with 300% visual prominence */
  const renderNavItems = () => {
    if (currentUser?.role === "vendor" || isVendorRoute) {
      return (
        <nav className="flex items-center gap-1 sm:gap-2 lg:gap-3" aria-label="Partner Navigation">
          <Link
            href="/partners/dashboard"
            className={`text-[13px] xl:text-[14px] font-semibold px-3 py-2 transition ${
              pathname === "/partners/dashboard"
                ? "jaatri-nav-active rounded-[7px]"
                : "text-[#142238]/80 dark:text-[#f3f8f6]/80 hover:text-[#142238] dark:hover:text-[#F3F1E8] hover:bg-black/5 dark:hover:bg-white/5 rounded-[8px]"
            }`}
          >
            <LocalizedText id="nav.dashboard" fallback="Dashboard" />
          </Link>

          <Link
            href="/partner/active-ride"
            className={`relative text-[13px] xl:text-[14px] font-semibold px-3 py-2 transition ${
              pathname === "/partner/active-ride"
                ? "jaatri-nav-active rounded-[7px]"
                : "text-[#142238]/80 dark:text-[#f3f8f6]/80 hover:text-[#142238] dark:hover:text-[#F3F1E8] hover:bg-black/5 dark:hover:bg-white/5 rounded-[8px]"
            }`}
          >
            <LocalizedText id="nav.activeRide" fallback="Active Ride" />
            {pendingCount > 0 && (
              <span className="absolute -top-1 -right-2 w-5 h-5 bg-[#E34222] dark:bg-[#E06A50] text-white text-[11px] rounded-full flex items-center justify-center font-black">
                {pendingCount}
              </span>
            )}
          </Link>

          <Link
            href="/partner/pending-requests"
            className={`relative text-[13px] xl:text-[14px] font-semibold px-3 py-2 transition ${
              pathname === "/partner/pending-requests"
                ? "jaatri-nav-active rounded-[7px]"
                : "text-[#142238]/80 dark:text-[#f3f8f6]/80 hover:text-[#142238] dark:hover:text-[#F3F1E8] hover:bg-black/5 dark:hover:bg-white/5 rounded-[8px]"
            }`}
          >
            <LocalizedText id="nav.requests" fallback="Requests" />
            {pendingCount > 0 && (
              <span className="absolute -top-1 -right-2 w-5 h-5 bg-[#E34222] dark:bg-[#E06A50] text-white text-[11px] rounded-full flex items-center justify-center font-black">
                {pendingCount}
              </span>
            )}
          </Link>

          <Link
            href="/partner/bookings"
            className={`relative text-[13px] xl:text-[14px] font-semibold px-3 py-2 transition ${
              pathname === "/partner/bookings"
                ? "jaatri-nav-active rounded-[7px]"
                : "text-[#142238]/80 dark:text-[#f3f8f6]/80 hover:text-[#142238] dark:hover:text-[#F3F1E8] hover:bg-black/5 dark:hover:bg-white/5 rounded-[8px]"
            }`}
          >
            <LocalizedText id="nav.bookings" fallback="Bookings" />
            {activeCount > 0 && (
              <span className="absolute -top-1 -right-2 w-5 h-5 bg-emerald-600 dark:bg-emerald-500 text-white text-[11px] rounded-full flex items-center justify-center font-black">
                {activeCount}
              </span>
            )}
          </Link>

          <Link
            href="/partner/wallet"
            className={`text-[13px] xl:text-[14px] font-semibold px-3 py-2 transition ${
              pathname === "/partner/wallet"
                ? "jaatri-nav-active rounded-[7px]"
                : "text-[#142238]/80 dark:text-[#f3f8f6]/80 hover:text-[#142238] dark:hover:text-[#F3F1E8] hover:bg-black/5 dark:hover:bg-white/5 rounded-[8px]"
            }`}
          >
            <LocalizedText id="nav.wallet" fallback="Wallet" />
          </Link>
        </nav>
      );
    }

    return (
      <nav className="flex items-center gap-1.5 sm:gap-2 lg:gap-3" aria-label="Main Navigation">
        {NAV_ITEMS.filter(item => !workspace || item !== "Bookings").map((item) => {
          const href = NAV_ROUTES[item];
          const active = pathname === href;
          return (
            <Link
              key={item}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`text-base sm:text-[13px] xl:text-[14px] px-3.5 sm:px-4 py-1.5 sm:py-2 transition-all duration-150 active:scale-[0.97] ${
                active
                  ? "jaatri-nav-active rounded-lg"
                  : "text-[#142238]/85 dark:text-[#f3f8f6]/85 hover:text-[#142238] dark:hover:text-[#F3F1E8] hover:bg-black/5 dark:hover:bg-white/5 font-semibold rounded-[8px]"
              }`}
            >
              <LocalizedText id={NAV_KEYS[item] || item} fallback={item} />
            </Link>
          );
        })}

        {workspace && (
          <Link href={workspace.href} aria-current={pathname === workspace.href ? "page" : undefined}
            className="rounded-lg px-3 py-2 text-sm font-semibold hover:bg-[var(--surface-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]">
            {workspace.title}
          </Link>
        )}
      </nav>
    );
  };

  return (
    <>
      {/* ================= SEAMLESS HEADER / NAVBAR ================= */}
      <header
        className={`jaatri-shell-header fixed top-0 left-0 w-full z-50 px-4 sm:px-6 lg:px-8 ${mobileTitle ? "jaatri-app-header" : ""}`}
      >
        <div className={`max-w-7xl mx-auto ${mobileTitle ? "h-14 md:h-24" : "h-[68px] sm:h-20 md:h-24"} pt-1 sm:pt-0 flex items-center justify-between transition-all duration-300`}>
          {/* LEFT: BRAND LOGO */}
          <div className="flex min-w-0 items-center gap-4 sm:gap-6 lg:gap-8">
            {mobileTitle && <span aria-hidden="true" className="text-xl font-bold tracking-tight md:hidden">{mobileTitle}</span>}
            <Link
              href={currentUser?.role === "vendor" || isVendorRoute ? "/partners/dashboard" : "/"}
              className={`items-center flex-shrink-0 active:scale-98 transition group py-1 ${mobileTitle ? "hidden md:flex" : "flex"}`}
              aria-label="Jaatri Home"
            >
              <Image
                src="/logojatri.png"
                alt="Jaatri by RideNow"
                width={260}
                height={82}
                className="h-8 sm:h-9 lg:h-11 w-auto object-contain block dark:hidden"
                priority
              />
              <Image
                src="/logojatri-dark.webp"
                alt="Jaatri by RideNow"
                width={260}
                height={82}
                className="h-8 sm:h-9 lg:h-11 w-auto object-contain hidden dark:block"
                priority
              />
            </Link>

            {/* DESKTOP NAV */}
            <div className="hidden lg:flex items-center">{renderNavItems()}</div>
          </div>

          {/* RIGHT: ONGOING RIDE, TOOLS & PROFILE */}
          <div className="flex items-center gap-2 sm:gap-3 relative">
            {/* Passenger Ongoing Ride Indicator */}
            {passengerActiveRide && (
              <Link
                href={`/ride/${passengerActiveRide._id}`}
                className="hidden sm:inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/40 text-xs sm:text-sm font-black animate-pulse transition hover:bg-emerald-500/30 active:scale-95"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <span>Ongoing Ride</span>
              </Link>
            )}

            {/* Account is a destination, not a duplicate dropdown/dashboard. */}
            <div className="hidden items-center gap-2 lg:flex">
              <Link href="/account" aria-label="Account" className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold hover:bg-[var(--surface-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]">
                <UserRound size={20} aria-hidden="true" /><span>Account</span>
              </Link>
              {!currentUser && status !== "loading" && !isVendorRoute && (
                <button type="button" onClick={() => openSignIn()} data-shell-primary className="min-h-11 rounded-lg bg-[var(--action-bg)] px-5 text-sm font-semibold text-[var(--action-fg)]">
                  <LocalizedText id="nav.signIn" fallback="Sign in" />
                </button>
              )}
            </div>

            {/* MOBILE HEADER RIGHT CONTROLS */}
            <div className="lg:hidden flex items-center gap-1.5">
              {/* MOBILE QUICK SIGN IN / PROFILE BUTTON */}
              {currentUser ? (
                <Link href="/account" aria-label="Account" className={`${mobileTitle || (!partner && bottomNavigationVisible) ? "hidden md:grid" : "grid"} min-h-11 min-w-11 place-items-center rounded-full text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]`}>
                  <UserRound size={22} aria-hidden="true" />
                </Link>
              ) : status === "loading" || isVendorRoute || mobileTitle ? null : (
                <button type="button" onClick={() => openSignIn()} data-shell-primary className="min-h-11 rounded-lg bg-[var(--action-bg)] px-3 text-xs font-semibold text-[var(--action-fg)]">
                  <LocalizedText id="nav.signIn" fallback="Sign in" />
                </button>
              )}

              {/* MOBILE HAMBURGER BUTTON */}
              {(
                <button
                  type="button"
                  onClick={() => setMenuOpen((p) => !p)}
                  className="grid min-h-11 min-w-11 place-items-center rounded-lg text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
                  aria-expanded={menuOpen}
                  aria-haspopup="dialog"
                  aria-controls={menuOpen ? drawerId : undefined}
                  aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
                >
                  {menuOpen ? <X size={22} /> : <Menu size={22} />}
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* More: secondary navigation, with core links only where the bottom navigation is absent. */}
      {menuOpen && (
        <AccessibleDialog id={drawerId} labelledBy={drawerTitleId} onClose={() => setMenuOpen(false)}
          className="fixed inset-y-0 right-0 left-auto m-0 h-[100dvh] max-h-none w-[min(100%,24rem)] max-w-none overflow-y-auto bg-[var(--surface-raised)] text-[var(--text-primary)] shadow-xl backdrop:bg-black/60">
          <div className="flex min-h-full flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] sm:px-6">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-[var(--border-default)] bg-[var(--surface-raised)] pb-3">
              <h2 id={drawerTitleId} data-dialog-heading tabIndex={-1} className="text-xl font-bold">Menu</h2>
              <button type="button" onClick={() => setMenuOpen(false)} aria-label="Close menu"
                className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-[var(--surface-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]">
                <X size={22} aria-hidden="true" />
              </button>
            </div>
            <nav aria-label="More navigation" className="mt-4 space-y-5">
              {passengerActiveRide && !partner && (
                <DrawerLink href={`/ride/${passengerActiveRide._id}`} current={pathname} close={() => setMenuOpen(false)} icon={Navigation} primary>Track current ride</DrawerLink>
              )}
              {partner ? (
                <section aria-label="Driver navigation" className={primaryDrawerClass}>
                  <h3 className="px-3 text-xs font-semibold text-[var(--text-secondary)]">Driving</h3>
                  <DrawerLink href="/partners/dashboard" current={pathname} close={() => setMenuOpen(false)} icon={House}>Dashboard</DrawerLink>
                  <DrawerLink href="/partner/pending-requests" current={pathname} close={() => setMenuOpen(false)} icon={ClipboardList} count={pendingCount} countLabel="pending">Requests</DrawerLink>
                  <DrawerLink href="/partner/active-ride" current={pathname} close={() => setMenuOpen(false)} icon={Navigation} count={activeCount} countLabel="active">Active ride</DrawerLink>
                  <DrawerLink href="/partner/bookings" current={pathname} close={() => setMenuOpen(false)} icon={CalendarDays}>Bookings</DrawerLink>
                  <DrawerLink href="/partner/wallet" current={pathname} close={() => setMenuOpen(false)} icon={Wallet}>Wallet & earnings</DrawerLink>
                </section>
              ) : !workspace ? (
                <section aria-label="Main destinations" className={primaryDrawerClass}>
                  <h3 className="px-3 text-xs font-semibold text-[var(--text-secondary)]">Navigate</h3>
                  <DrawerLink href="/" current={pathname} close={() => setMenuOpen(false)} icon={House}>Home</DrawerLink>
                  <DrawerLink href="/explore" current={pathname} close={() => setMenuOpen(false)} icon={Compass}>Explore</DrawerLink>
                  <DrawerLink href="/book" current={pathname} close={() => setMenuOpen(false)} icon={Car}>Book a ride</DrawerLink>
                  <DrawerLink href="/bookings" current={pathname} close={() => setMenuOpen(false)} icon={CalendarDays}>Bookings</DrawerLink>
                </section>
              ) : null}
              <section aria-label="Help and information" className="grid gap-1">
                <h3 className="px-3 text-xs font-semibold text-[var(--text-secondary)]">Help & information</h3>
                <DrawerLink href={currentUser && ["user", "vendor"].includes(currentUser.role ?? "") ? "/help/requests" : "/contact"} current={pathname} close={() => setMenuOpen(false)} icon={HelpCircle}>Help centre</DrawerLink>
                <DrawerLink href="/safety" current={pathname} close={() => setMenuOpen(false)} icon={ShieldCheck}>Ride safety</DrawerLink>
                {currentUser && ["user","vendor"].includes(currentUser.role ?? "") && <DrawerLink href="/contact" current={pathname} close={() => setMenuOpen(false)} icon={HelpCircle}>Contact & FAQs</DrawerLink>}
              </section>
              <section aria-label="Account and other services" className="grid gap-1">
                <h3 className="px-3 text-xs font-semibold text-[var(--text-secondary)]">More</h3>
                <div className={accountShortcutClass}><DrawerLink href="/account" current={pathname} close={() => setMenuOpen(false)} icon={UserRound}>Account</DrawerLink></div>
                {!partner && !workspace && <DrawerLink href="/fleet" current={pathname} close={() => setMenuOpen(false)} icon={Car}>Explore fleet</DrawerLink>}
                {!partner && !workspace && <DrawerLink href="/partner/onboard" current={pathname} close={() => setMenuOpen(false)} icon={Car}>Drive with Jaatri</DrawerLink>}
                {workspace && <DrawerLink href={workspace.href} current={pathname} close={() => setMenuOpen(false)} icon={ShieldCheck}>{workspace.title}</DrawerLink>}
              </section>
            </nav>
          </div>
        </AccessibleDialog>
      )}
    </>
  );
}

function DrawerLink({ href, current, close, primary, count, countLabel, icon: Icon, children }: {
  href: string; current: string | null; close: () => void; primary?: boolean;
  count?: number; countLabel?: string; icon?: LucideIcon; children: React.ReactNode;
}) {
  const active = current === href;
  return (
    <Link href={href} onClick={close} aria-current={active ? "page" : undefined}
      className={`flex min-h-12 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${primary
        ? "bg-[var(--action-bg)] text-[var(--action-fg)]" : active
        ? "bg-[var(--surface-subtle)]" : "hover:bg-[var(--surface-subtle)]"}`}>
      {Icon && <Icon size={20} aria-hidden="true" className="shrink-0" />}
      <span className="min-w-0 flex-1">{children}</span>
      {count ? <><span className="rounded-full border border-current px-2 text-xs" aria-hidden="true">{count}</span><span className="sr-only">, {count} {countLabel}</span></> : primary ? <ArrowRight size={17} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-[var(--text-secondary)]" />}
    </Link>
  );
}
