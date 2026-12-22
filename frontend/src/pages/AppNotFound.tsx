import { ArrowLeft, Compass } from "lucide-react";
import { Link } from "react-router-dom";

import { usePageMeta } from "../lib/usePageMeta";

export default function AppNotFound() {
  usePageMeta("Page not found - Averta");
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-16 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-line bg-surface text-ink-2">
        <Compass className="h-5 w-5" aria-hidden="true" />
      </span>
      <p className="av-eyebrow mt-5">404</p>
      <h1 className="mt-2 text-[22px] font-semibold tracking-tight text-ink">
        We couldn&apos;t find that page
      </h1>
      <p className="mt-2 max-w-md text-[13px] leading-relaxed text-ink-2">
        The page may have moved, or the link may be incomplete. Try one of the main workspace
        surfaces instead.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        <Link to="/app" className="av-btn av-btn-primary av-btn-sm">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Overview
        </Link>
        <Link to="/app/accounts" className="av-btn av-btn-secondary av-btn-sm">
          Accounts
        </Link>
        <Link to="/app/assistant" className="av-btn av-btn-secondary av-btn-sm">
          Ask Averta
        </Link>
      </div>
    </div>
  );
}
