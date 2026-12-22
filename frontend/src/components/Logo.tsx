import { useId } from "react";

import { cn } from "../lib/format";

/**
 * Averta brand mark: a stylized "A" with a signal-pulse crossbar on a
 * violet-to-navy rounded tile. Uses a per-instance gradient id so multiple
 * logos can render on the same page safely.
 */
export function AvertaLogo({ className }: { className?: string }) {
  const gradientId = `averta-mark-${useId().replace(/:/g, "")}`;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden shadow-md shadow-violet-900/20",
        className,
      )}
    >
      <svg viewBox="0 0 40 40" fill="none" className="h-full w-full">
        <defs>
          <linearGradient
            id={gradientId}
            x1="4"
            y1="2"
            x2="36"
            y2="38"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#a78bfa" />
            <stop offset="0.5" stopColor="#6d28d9" />
            <stop offset="1" stopColor="#0b1f33" />
          </linearGradient>
        </defs>
        <rect width="40" height="40" rx="11" fill={`url(#${gradientId})`} />
        <path
          d="M20 9.5 30.5 28.5M20 9.5 9.5 28.5"
          stroke="#ffffff"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M11.8 21h3.8l2-3.8 2.4 7.2 2.2-3.4h6"
          stroke="#ffffff"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
