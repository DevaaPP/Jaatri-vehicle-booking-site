"use client";

import { LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { useId, type ComponentPropsWithoutRef, type ReactNode } from "react";

/** Scope the shared highlight to one independent group of choices. */
export function GlidingSelection({ children }: { children: ReactNode }) {
  const groupId = useId();
  return <LayoutGroup id={groupId}>{children}</LayoutGroup>;
}

/** Place inside a relative, isolated option. Its native selected state still owns semantics. */
export function SelectionPill({
  active,
  className = "bg-[var(--surface-subtle)]",
}: {
  active: boolean;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  if (!active) return null;
  const classes = `pointer-events-none absolute inset-0 -z-10 rounded-[inherit] ${className}`;
  if (reduceMotion) {
    return <span aria-hidden="true" data-selection-pill="" className={classes} />;
  }
  return (
    <motion.span
      aria-hidden="true"
      data-selection-pill=""
      initial={false}
      layoutId="selection-pill"
      transition={{ layout: { duration: 0.21, ease: [0.22, 1, 0.36, 1] } }}
      className={classes}
    />
  );
}

type SwitchProps = Omit<ComponentPropsWithoutRef<"button">, "children" | "role" | "type" | "aria-checked"> & {
  checked: boolean;
};

/** A keyboard-operable switch with a full-size target and a reduced-motion-safe thumb. */
export function GlidingSwitch({ checked, className = "", ...props }: SwitchProps) {
  return (
    <button
      {...props}
      type="button"
      role="switch"
      aria-checked={checked}
      className={`inline-grid min-h-11 min-w-11 shrink-0 cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    >
      <span
        aria-hidden="true"
        className={`relative block h-6 w-11 rounded-full border transition-colors duration-200 motion-reduce:transition-none forced-colors:border-[ButtonText] ${
          checked ? "border-[var(--action-bg)] bg-[var(--action-bg)] forced-colors:bg-[Highlight]" : "border-[var(--text-secondary)] bg-[var(--surface-subtle)]"
        }`}
      >
        <span data-switch-thumb="" className={`absolute left-0.5 top-0.5 size-[18px] rounded-full transition-transform duration-200 ease-out motion-reduce:transition-none ${
          checked ? "translate-x-5 bg-[var(--action-fg)] forced-colors:bg-[HighlightText]" : "translate-x-0 bg-[var(--text-secondary)] forced-colors:bg-[ButtonText]"
        }`} />
      </span>
    </button>
  );
}
