import type { ReactNode } from "react";
import Link from "next/link";

type RiderPageHeadProps = {
  title: string;
  description?: string;
  section?: string;
  accountContext?: boolean;
  action?: ReactNode;
};

export default function RiderPageHead({ title, description, section, accountContext, action }: RiderPageHeadProps) {
  return (
    <header className="mb-6 sm:mb-8">
      <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-4">
        <div className="min-w-0">
          {accountContext ? (
            <Link href="/account" className="mb-1 inline-flex min-h-11 items-center text-sm font-semibold text-[var(--text-secondary)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]">Account</Link>
          ) : section ? (
            <p className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">{section}</p>
          ) : null}
          <h1 className="text-[clamp(1.75rem,5vw,2.5rem)] font-bold leading-tight tracking-tight text-[var(--text-primary)]">{title}</h1>
          {description && <p className="mt-2 max-w-[53ch] text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">{description}</p>}
        </div>
        {action}
      </div>
    </header>
  );
}
