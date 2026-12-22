import { ArrowRight, Check } from "lucide-react";
import { Link } from "react-router-dom";
import type { ReactNode } from "react";

import { cn } from "../lib/format";

export function SignalArtwork({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 720 480"
      fill="none"
      aria-hidden="true"
      className={cn("pointer-events-none select-none", className)}
    >
      <defs>
        <linearGradient id="signal-line" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#a78bfa" stopOpacity="0" />
          <stop offset="28%" stopColor="#a78bfa" stopOpacity="0.95" />
          <stop offset="62%" stopColor="#60a5fa" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#60a5fa" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="signal-line-soft" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#a78bfa" stopOpacity="0" />
          <stop offset="45%" stopColor="#a78bfa" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#60a5fa" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="signal-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#a78bfa" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#a78bfa" stopOpacity="0" />
        </radialGradient>
        <pattern id="signal-dots" width="28" height="28" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="1" fill="#ffffff" fillOpacity="0.12" />
        </pattern>
      </defs>
      <rect x="0" y="0" width="720" height="480" fill="url(#signal-dots)" />
      <ellipse cx="430" cy="240" rx="310" ry="210" fill="url(#signal-glow)" />
      {/* Pulse lines: original "signal" motif derived from the Averta logo crossbar */}
      <path
        d="M-20 300 C 90 300, 110 232, 170 232 S 250 286, 300 286 S 360 160, 408 160 S 468 250, 520 250 S 590 196, 640 196 S 700 226, 760 226"
        stroke="url(#signal-line)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M-20 348 C 100 348, 130 300, 190 300 S 260 332, 320 332 S 380 232, 438 232 S 500 302, 556 302 S 640 252, 760 264"
        stroke="url(#signal-line-soft)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M-20 250 C 80 250, 120 190, 180 190 S 250 232, 310 232 S 372 114, 424 114 S 486 200, 544 200 S 620 156, 760 170"
        stroke="url(#signal-line-soft)"
        strokeWidth="1.1"
        strokeLinecap="round"
        opacity="0.7"
      />
      <g fill="#a78bfa">
        <circle cx="408" cy="160" r="3.5" />
        <circle cx="438" cy="232" r="2.8" fillOpacity="0.8" />
        <circle cx="170" cy="232" r="2.6" fillOpacity="0.7" />
        <circle cx="424" cy="114" r="2.6" fillOpacity="0.8" />
      </g>
    </svg>
  );
}

export function ProductWindow({
  src,
  alt,
  url = "averta-demo.onrender.com/app",
  priority = false,
  className,
}: {
  src: string;
  alt: string;
  url?: string;
  priority?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("mk-window", className)}>
      <div className="flex h-10 items-center gap-2 border-b border-mk-border bg-[#081624] px-3.5">
        <span className="flex items-center gap-1.5" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
        </span>
        <span className="mx-auto hidden max-w-[60%] items-center gap-1.5 truncate rounded-md border border-white/10 bg-white/[0.04] px-3 py-1 font-mono text-[11px] text-mk-ink-muted sm:inline-flex">
          <span className="h-1.5 w-1.5 rounded-full bg-mk-bright" aria-hidden="true" />
          {url}
        </span>
        <span className="ml-auto text-[11px] font-medium text-mk-ink-muted sm:ml-0">Synthetic demo</span>
      </div>
      <img
        src={src}
        alt={alt}
        width={1440}
        height={900}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={priority ? "high" : "auto"}
        className="block h-auto w-full bg-[#08090a]"
      />
    </div>
  );
}

export function CheckList({
  items,
  tone = "light",
  className,
}: {
  items: string[];
  tone?: "light" | "ink";
  className?: string;
}) {
  return (
    <ul className={cn("space-y-2.5", className)}>
      {items.map((item) => (
        <li
          key={item}
          className={cn(
            "flex gap-2.5 text-sm leading-relaxed",
            tone === "ink" ? "text-mk-text/85" : "text-mk-slate",
          )}
        >
          <span
            className={cn(
              "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full",
              tone === "ink" ? "bg-mk-bright/15 text-mk-bright" : "bg-[#ede9fe] text-mk-teal",
            )}
            aria-hidden="true"
          >
            <Check className="h-3 w-3" strokeWidth={2.5} />
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export function MarketingCta({
  to,
  children,
  variant = "primary",
  className,
}: {
  to: string;
  children: ReactNode;
  variant?: "primary" | "secondary" | "ink" | "inkSecondary";
  className?: string;
}) {
  const base = "av-btn av-btn-lg max-sm:w-full";
  if (variant === "primary") {
    return (
      <Link to={to} className={cn(base, "av-btn-primary", className)}>
        {children} <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    );
  }
  if (variant === "secondary") {
    return (
      <Link to={to} className={cn(base, "av-btn-secondary", className)}>
        {children}
      </Link>
    );
  }
  if (variant === "ink") {
    return (
      <Link
        to={to}
        className={cn(
          base,
          "border border-transparent bg-[#a78bfa] text-[#1e1338] hover:bg-[#c4b5fd]",
          className,
        )}
      >
        {children} <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    );
  }
  return (
    <Link
      to={to}
      className={cn(
        base,
        "border border-white/15 bg-white/[0.04] text-mk-text hover:border-white/25 hover:bg-white/[0.08]",
        className,
      )}
    >
      {children}
    </Link>
  );
}

export function Eyebrow({
  children,
  tone = "light",
  className,
}: {
  children: ReactNode;
  tone?: "light" | "ink";
  className?: string;
}) {
  return (
    <p
      className={cn(
        "mk-eyebrow",
        tone === "ink" ? "text-mk-bright" : "text-mk-teal",
        className,
      )}
    >
      {children}
    </p>
  );
}

export function MarketingSectionHead({
  eyebrow,
  title,
  lead,
  tone = "light",
  align = "left",
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  lead?: ReactNode;
  tone?: "light" | "ink";
  align?: "left" | "center";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "max-w-3xl",
        align === "center" && "mx-auto text-center",
        className,
      )}
    >
      {eyebrow ? <Eyebrow tone={tone}>{eyebrow}</Eyebrow> : null}
      <h2
        className={cn(
          "mk-h2 mt-3",
          tone === "ink" ? "text-mk-text" : "text-mk-navy",
        )}
      >
        {title}
      </h2>
      {lead ? (
        <p
          className={cn(
            "mt-4 text-[16px] leading-relaxed sm:text-[17px]",
            tone === "ink" ? "text-mk-ink-muted" : "text-mk-slate",
          )}
        >
          {lead}
        </p>
      ) : null}
    </div>
  );
}
