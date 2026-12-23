"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { useSignOut } from "@/shared/hooks/useSignOut";
import styles from "./admin-ui.module.css";

const nav = [
  { title: "Overview", href: "/admin/dashboard", routes: ["/admin/dashboard"] },
  { title: "Verification", href: "/admin/dashboard#verification", routes: ["/admin/vendors", "/admin/vehicles", "/admin/students"] },
  { title: "Payments", href: "/admin/dashboard#payments", routes: ["/admin/withdrawals"] },
  { title: "Pricing", href: "/admin/dashboard#pricing-controls", routes: ["/admin/pricing", "/admin/coupons"] },
  { title: "Support", href: "/admin/dashboard#team-support", routes: ["/admin/support", "/admin/staff"] },
  { title: "Safety & audit", href: "/admin/dashboard#safety-audit", routes: ["/admin/safety", "/admin/activity"] },
] as const;

const reviewOutcomeKey = "jaatri-admin-review-outcome";
const reviewOutcomes = {
  "vendor-approved": "Vendor approved.",
  "vendor-rejected": "Vendor rejected.",
  "vehicle-approved": "Vehicle approved.",
  "vehicle-rejected": "Vehicle rejected.",
} as const;

export function recordAdminReviewOutcome(outcome: keyof typeof reviewOutcomes) {
  try { sessionStorage.setItem(reviewOutcomeKey, outcome); } catch { /* Navigation must still work. */ }
}

export function consumeAdminReviewOutcome() {
  try {
    const value = sessionStorage.getItem(reviewOutcomeKey);
    if (!value) return "";
    sessionStorage.removeItem(reviewOutcomeKey);
    return Object.hasOwn(reviewOutcomes, value) ? reviewOutcomes[value as keyof typeof reviewOutcomes] : "";
  } catch { return ""; }
}

export default function AdminChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { isSigningOut, signOutError, handleSignOut } = useSignOut();
  return (
    <div className={styles.shell}>
      {pathname === "/admin/dashboard" && <a href="#admin-content" className={styles.skipDesk}>Skip to dashboard</a>}
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/admin/dashboard" className={styles.brand}>
            <span className={styles.brandGlyph} lang="as" aria-hidden="true">য</span>
            <span className={styles.brandText}>
              Jaatri <small>Operations</small>
            </span>
          </Link>
          <button type="button" className={styles.button} onClick={handleSignOut} disabled={isSigningOut}>
            <LogOut size={15} aria-hidden="true" /> {isSigningOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
        {signOutError && <p role="alert">{signOutError}</p>}
        <nav className={styles.adminNav} aria-label="Admin sections">
          {nav.map(({ href, title, routes }) => {
            const inSection = routes.some((route) => pathname === route || pathname?.startsWith(`${route}/`));
            return <Link key={href} href={href} aria-current={pathname === href ? "page" : inSection ? "location" : undefined}>{title}</Link>;
          })}
        </nav>
      </header>
      {children}
    </div>
  );
}

export function ReviewIntro({
  eyebrow, title, detail, status,
}: { eyebrow: string; title: string; detail?: string; status?: ReactNode }) {
  return (
    <div className={styles.reviewIntro}>
      <Link href="/admin/dashboard" className={`${styles.reviewBack} ${styles.button}`}>
        <ArrowLeft size={15} aria-hidden="true" /> Review desk
      </Link>
      <div>
        <p className={styles.eyebrow}>{eyebrow}</p>
        <h1 className={styles.reviewTitle}>{title}</h1>
        {detail && <p className={styles.reviewMeta}>{detail}</p>}
      </div>
      {status}
    </div>
  );
}
