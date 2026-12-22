import { ArrowRight, Code2, Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";

import { GITHUB_DOCS, GITHUB_URL, MARKETING_NAV } from "../lib/navigation";
import { cn } from "../lib/format";
import { AvertaLogo } from "./Logo";

function MarketingHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    const focusFirst = window.requestAnimationFrame(() => {
      menuRef.current?.querySelector<HTMLElement>("a, button")?.focus();
    });
    return () => {
      window.cancelAnimationFrame(focusFirst);
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.07] bg-mk-ink/95 backdrop-blur-md">
      <div className="mk-container flex h-16 items-center justify-between gap-4">
        <Link
          to="/"
          className="flex items-center gap-2.5 rounded-md text-mk-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mk-bright"
          aria-label="Averta home"
        >
          <AvertaLogo className="h-8 w-8 rounded-[10px] shadow-none" />
          <span className="text-[16px] font-semibold tracking-tight text-mk-text">Averta</span>
        </Link>

        <nav aria-label="Marketing" className="hidden items-center gap-1 lg:flex">
          {MARKETING_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  "rounded-md px-3 py-2 text-[13px] font-medium transition-colors duration-100",
                  isActive
                    ? "bg-white/[0.08] text-mk-text"
                    : "text-mk-ink-muted hover:bg-white/[0.06] hover:text-mk-text",
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
          <a
            href="/docs"
            className="rounded-md px-3 py-2 text-[13px] font-medium text-mk-ink-muted transition-colors duration-100 hover:bg-white/[0.06] hover:text-mk-text"
          >
            Docs
          </a>
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-mk-ink-muted transition-colors hover:bg-white/[0.06] hover:text-mk-text"
            aria-label="Averta on GitHub"
            title="Averta on GitHub"
          >
            <Code2 className="h-4 w-4" aria-hidden="true" />
          </a>
          <Link to="/app" className="av-btn av-btn-inverse av-btn-sm">
            Open live demo <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <button
          type="button"
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-mk-text transition-colors hover:bg-white/[0.08] lg:hidden"
          aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={menuOpen}
          aria-controls="marketing-mobile-menu"
          onClick={() => setMenuOpen((value) => !value)}
        >
          {menuOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {menuOpen ? (
        <div
          id="marketing-mobile-menu"
          ref={menuRef}
          role="dialog"
          aria-modal="true"
          aria-label="Site navigation"
          className="av-animate-fade fixed inset-x-0 bottom-0 top-16 z-50 flex flex-col bg-mk-ink/[0.98] px-6 pb-8 pt-6 text-mk-text backdrop-blur-xl lg:hidden"
        >
          <nav aria-label="Mobile marketing" className="flex-1">
            <ul className="space-y-1">
              {MARKETING_NAV.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    onClick={() => setMenuOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        "block rounded-lg px-2 py-3 text-[18px] font-medium",
                        isActive ? "text-mk-text" : "text-mk-ink-muted hover:text-mk-text",
                      )
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
              <li>
                <a
                  href="/docs"
                  className="block rounded-lg px-2 py-3 text-[18px] font-medium text-mk-ink-muted hover:text-mk-text"
                >
                  API docs
                </a>
              </li>
              <li>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 rounded-lg px-2 py-3 text-[18px] font-medium text-mk-ink-muted hover:text-mk-text"
                >
                  GitHub <Code2 className="h-4 w-4" aria-hidden="true" />
                </a>
              </li>
            </ul>
          </nav>
          <div className="mt-6 border-t border-white/10 pt-5">
            <Link
              to="/app"
              onClick={() => setMenuOpen(false)}
              className="av-btn av-btn-inverse av-btn-lg w-full"
            >
              Open live demo <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <p className="mt-3 text-center text-xs text-mk-ink-muted">
              No sign-up. Read-only. Synthetic data.
            </p>
          </div>
        </div>
      ) : null}
    </header>
  );
}

function MarketingFooter() {
  const columns: Array<{ title: string; links: Array<{ label: string; href: string; external?: boolean }> }> = [
    {
      title: "Product",
      links: [
        { label: "Product overview", href: "/product" },
        { label: "Model & data", href: "/model-and-data" },
        { label: "Open live demo", href: "/app" },
        { label: "API reference", href: "/docs", external: true },
      ],
    },
    {
      title: "Explore",
      links: [
        { label: "Revenue Command Center", href: "/app" },
        { label: "Accounts workspace", href: "/app/accounts" },
        { label: "Model Lab", href: "/app/model" },
        { label: "Ask Averta", href: "/app/assistant" },
      ],
    },
    {
      title: "Project",
      links: [
        { label: "About Averta", href: "/about" },
        { label: "What's new", href: "/updates" },
        { label: "GitHub repository", href: GITHUB_URL, external: true },
        { label: "Architecture", href: GITHUB_DOCS.architecture, external: true },
      ],
    },
    {
      title: "Evidence",
      links: [
        { label: "Model card", href: GITHUB_DOCS.modelCard, external: true },
        { label: "Data card", href: GITHUB_DOCS.dataCard, external: true },
        { label: "OpenUI assistant notes", href: GITHUB_DOCS.openui, external: true },
        { label: "Roadmap", href: GITHUB_DOCS.roadmap, external: true },
      ],
    },
  ];
  return (
    <footer className="border-t border-white/[0.07] bg-mk-ink text-mk-text">
      <div className="mk-container py-12 lg:py-16">
        <div className="grid gap-10 lg:grid-cols-[1.2fr_2fr]">
          <div>
            <Link to="/" className="inline-flex items-center gap-2.5" aria-label="Averta home">
              <AvertaLogo className="h-8 w-8 rounded-[10px] shadow-none" />
              <span className="text-[16px] font-semibold tracking-tight text-mk-text">Averta</span>
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-mk-ink-muted">
              The churn-risk briefing workspace for B2B SaaS revenue and customer-success teams,
              demonstrated on the synthetic InsightFlow portfolio.
            </p>
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-mk-ink-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-mk-bright" aria-hidden="true" />
              Synthetic data · Snapshot 2024-12-31
            </div>
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            {columns.map((column) => (
              <div key={column.title}>
                <h3 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-mk-ink-muted">
                  {column.title}
                </h3>
                <ul className="mt-3 space-y-2">
                  {column.links.map((link) => (
                    <li key={link.label}>
                      {link.external ? (
                        <a
                          href={link.href}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[13px] text-mk-text/85 transition-colors hover:text-mk-text"
                        >
                          {link.label}
                        </a>
                      ) : (
                        <Link
                          to={link.href}
                          className="text-[13px] text-mk-text/85 transition-colors hover:text-mk-text"
                        >
                          {link.label}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-12 flex flex-col gap-3 border-t border-white/10 pt-6 text-xs text-mk-ink-muted sm:flex-row sm:items-center sm:justify-between">
          <p>Averta · formerly ChurnGuard AI · MIT License</p>
          <p>InsightFlow is a fictional company. Every account, event, and outcome is synthetic.</p>
        </div>
      </div>
    </footer>
  );
}

export default function MarketingLayout() {
  const location = useLocation();
  useEffect(() => {
    if (location.hash) {
      const target = document.getElementById(location.hash.slice(1));
      if (target) {
        window.requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [location.pathname, location.hash]);

  return (
    <div className="flex min-h-screen flex-col bg-mk-paper text-mk-navy">
      <a
        href="#marketing-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[120] focus:rounded-lg focus:bg-mk-paper focus:px-3 focus:py-2 focus:text-sm focus:text-mk-navy focus:shadow-pop"
      >
        Skip to content
      </a>
      <MarketingHeader />
      <main id="marketing-main" className="min-w-0 flex-1">
        <Outlet />
      </main>
      <MarketingFooter />
    </div>
  );
}
