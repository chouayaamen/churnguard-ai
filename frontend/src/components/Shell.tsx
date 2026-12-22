import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  Check,
  ChevronRight,
  CircleHelp,
  Code2,
  Copy,
  Database,
  ExternalLink,
  FlaskConical,
  LayoutDashboard,
  Layers,
  Menu,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings2,
  Sparkles,
  Sun,
  Users,
  type LucideIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";

import {
  API_DOCS_URL,
  apiGet,
  type AccountsResponse,
  type HealthResponse,
} from "../lib/api";
import { cn } from "../lib/format";
import {
  APP_NAV,
  GITHUB_URL,
  PRESET_VIEWS,
  type AppNavItem,
} from "../lib/navigation";
import { applyDensity, readDensity, useThemeMode, type Density, type ThemeMode } from "../lib/theme";
import { AvertaLogo } from "./Logo";
import { Dialog, Drawer, IconButton, RiskPill, useToast } from "./ui";

/* -------------------------------------------------------------------------- */
/* Sidebar                                                                     */
/* -------------------------------------------------------------------------- */

function SidebarContent({
  collapsed,
  onNavigate,
  health,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
  health?: HealthResponse;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        className={cn(
          "flex h-14 shrink-0 items-center gap-2 border-b border-line-subtle px-3",
          collapsed && "justify-center px-0",
        )}
      >
        <Link
          to="/app"
          onClick={onNavigate}
          className="flex min-w-0 items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--av-focus-ring)]"
          aria-label="Averta application home"
        >
          <AvertaLogo className="h-8 w-8 rounded-[10px] shadow-none" />
          {!collapsed ? (
            <span className="truncate text-[15px] font-semibold tracking-tight text-ink">
              Averta
            </span>
          ) : null}
        </Link>
        {!collapsed ? (
          <span className="ml-auto hidden rounded-md border border-line-subtle px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-3 lg:inline">
            Demo
          </span>
        ) : null}
      </div>

      <div className={cn("shrink-0 px-3 pt-3", collapsed && "px-2")}>
        {collapsed ? (
          <div
            className="flex h-9 items-center justify-center rounded-lg border border-line-subtle bg-subtle text-[11px] font-semibold text-ink-2"
            title="InsightFlow demo - synthetic portfolio"
            aria-label="InsightFlow demo, synthetic portfolio"
          >
            IF
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-lg border border-line-subtle bg-subtle/70 px-2.5 py-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface text-[10px] font-semibold text-ink-2 shadow-xs">
              IF
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold leading-4 text-ink">InsightFlow demo</p>
              <p className="truncate text-[11px] leading-4 text-ink-3">Synthetic portfolio</p>
            </div>
          </div>
        )}
      </div>

      <nav aria-label="Primary" className={cn("scroll-thin min-h-0 flex-1 overflow-y-auto px-3 pb-2 pt-3", collapsed && "px-2")}>
        <ul className="space-y-0.5">
          {APP_NAV.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                title={collapsed ? item.label : undefined}
                aria-label={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  cn(
                    "relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors duration-100",
                    isActive
                      ? "bg-muted text-ink"
                      : "text-ink-2 hover:bg-subtle hover:text-ink",
                    collapsed && "justify-center px-0",
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-brand transition-opacity",
                        isActive ? "opacity-100" : "opacity-0",
                      )}
                    />
                    <item.icon className="h-[17px] w-[17px] shrink-0" aria-hidden="true" />
                    <span className={cn(collapsed && "sr-only")}>{item.label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>

        {!collapsed ? (
          <div className="mt-5">
            <p className="av-eyebrow mb-1.5 px-2.5">Views</p>
            <ul className="space-y-0.5">
              {PRESET_VIEWS.map((view) => (
                <li key={view.name}>
                  <Link
                    to={`/app/accounts?${view.query}`}
                    onClick={onNavigate}
                    className="flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-[13px] text-ink-2 transition-colors hover:bg-subtle hover:text-ink"
                    title={view.description}
                  >
                    <span className="truncate">{view.name}</span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </nav>

      <div className={cn("shrink-0 border-t border-line-subtle p-3", collapsed && "px-2")}>
        {collapsed ? (
          <div className="flex flex-col items-center gap-1.5">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-md text-ink-2"
              title={
                health
                  ? `Live model: ${health.model_name} · snapshot ${health.snapshot_date}`
                  : "API status unavailable"
              }
            >
              <Database className="h-4 w-4" aria-hidden="true" />
            </span>
            <a
              href={API_DOCS_URL}
              target="_blank"
              rel="noreferrer"
              className="flex h-8 w-8 items-center justify-center rounded-md text-ink-2 hover:bg-subtle hover:text-ink"
              aria-label="API docs"
              title="API docs"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
            </a>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="flex h-8 w-8 items-center justify-center rounded-md text-ink-2 hover:bg-subtle hover:text-ink"
              aria-label="GitHub repository"
              title="GitHub repository"
            >
              <Code2 className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        ) : (
          <>
            <div className="rounded-lg border border-line-subtle bg-subtle/70 px-2.5 py-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-2">
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    health ? "bg-risk-low" : "bg-risk-medium",
                  )}
                  aria-hidden="true"
                />
                {health ? "Live model" : "API status"}
              </div>
              <p className="mt-1 truncate text-xs font-semibold text-ink" title={health?.model_name}>
                {health ? health.model_name : "Unavailable"}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-3 tabular">
                {health ? `Snapshot ${health.snapshot_date}` : "Could not reach /health"}
              </p>
            </div>
            <div className="mt-2 flex items-center justify-between px-1 text-[12px]">
              <a
                href={API_DOCS_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-ink-2 transition-colors hover:text-ink"
              >
                API docs <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-ink-2 transition-colors hover:text-ink"
              >
                GitHub <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Preferences popover                                                         */
/* -------------------------------------------------------------------------- */

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string; icon: LucideIcon }> = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

function PreferencesPopover() {
  const [open, setOpen] = useState(false);
  const { mode, setMode } = useThemeMode();
  const [density, setDensity] = useState<Density>(() => readDensity());
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.requestAnimationFrame(() => {
      panelRef.current?.querySelector<HTMLElement>("button[aria-pressed='true']")?.focus();
    });
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const chooseDensity = (next: Density) => {
    setDensity(next);
    applyDensity(next);
  };

  return (
    <div ref={containerRef} className="relative">
      <IconButton
        ref={triggerRef}
        label="Preferences: theme and density"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Settings2 className="h-4 w-4" aria-hidden="true" />
      </IconButton>
      {open ? (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Preferences"
          className="av-animate-pop absolute right-0 top-[calc(100%+8px)] z-50 w-72 rounded-xl border border-line bg-elevated p-3 shadow-pop"
        >
          <p className="av-eyebrow mb-2">Appearance</p>
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Theme">
            {THEME_OPTIONS.map((option) => {
              const selected = mode === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setMode(option.value)}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-lg border px-2 py-2 text-xs font-medium transition-colors",
                    selected
                      ? "border-brand bg-brand-soft text-ink"
                      : "border-line bg-surface text-ink-2 hover:bg-subtle hover:text-ink",
                  )}
                >
                  <option.icon className="h-4 w-4" aria-hidden="true" />
                  {option.label}
                </button>
              );
            })}
          </div>
          <p className="mt-4 text-[11px] leading-relaxed text-ink-3">
            System follows your operating system preference. The choice is stored in this browser.
          </p>
          <p className="av-eyebrow mb-2 mt-4">Table density</p>
          <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Table density">
            {(["comfortable", "compact"] as const).map((option) => {
              const selected = density === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => chooseDensity(option)}
                  className={cn(
                    "rounded-lg border px-2 py-1.5 text-xs font-medium capitalize transition-colors",
                    selected
                      ? "border-brand bg-brand-soft text-ink"
                      : "border-line bg-surface text-ink-2 hover:bg-subtle hover:text-ink",
                  )}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Command palette                                                             */
/* -------------------------------------------------------------------------- */

type PaletteItem = {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  onSelect: () => void;
};

function CommandPalette({
  open,
  onClose,
  onOpenPreferencesHint,
}: {
  open: boolean;
  onClose: () => void;
  onOpenPreferencesHint: () => void;
}) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const navigate = useNavigate();
  const { push } = useToast();
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  const trimmed = query.trim();
  const isNumeric = trimmed.length > 0 && /^\d+$/.test(trimmed);
  const accountsQuery = useQuery({
    queryKey: ["palette-accounts", trimmed],
    queryFn: () =>
      apiGet<AccountsResponse>("/accounts", {
        search: trimmed.slice(0, 50),
        limit: 5,
        sort: "priority_desc",
      }),
    enabled: open && isNumeric,
    staleTime: 30_000,
  });

  const baseItems = useMemo<PaletteItem[]>(() => {
    const navItem = (item: AppNavItem): PaletteItem => ({
      id: `nav:${item.to}`,
      group: "Navigate",
      label: item.label,
      hint: item.description,
      icon: <item.icon className="h-4 w-4" aria-hidden="true" />,
      onSelect: () => navigate(item.to),
    });
    const items: PaletteItem[] = [
      ...APP_NAV.map(navItem),
      {
        id: "nav:home",
        group: "Navigate",
        label: "Marketing site",
        hint: "Public home page",
        icon: <LayoutDashboard className="h-4 w-4" aria-hidden="true" />,
        onSelect: () => navigate("/"),
      },
      ...PRESET_VIEWS.map<PaletteItem>((view) => ({
        id: `view:${view.name}`,
        group: "Views",
        label: view.name,
        hint: view.description,
        icon: <Layers className="h-4 w-4" aria-hidden="true" />,
        onSelect: () => navigate(`/app/accounts?${view.query}`),
      })),
      {
        id: "action:copy-url",
        group: "Actions",
        label: "Copy current URL",
        hint: "Share the exact view you are looking at",
        icon: <Copy className="h-4 w-4" aria-hidden="true" />,
        onSelect: () => {
          if (navigator.clipboard?.writeText) {
            navigator.clipboard
              .writeText(window.location.href)
              .then(() => push("Link copied to clipboard", "success"))
              .catch(() => push("Could not copy the URL in this browser", "error"));
          } else {
            push("Clipboard is unavailable in this browser", "error");
          }
        },
      },
      {
        id: "action:theme",
        group: "Actions",
        label: "Theme and density preferences",
        hint: "Light, dark, system and table density",
        icon: <Sun className="h-4 w-4" aria-hidden="true" />,
        onSelect: () => onOpenPreferencesHint(),
      },
      {
        id: "action:docs",
        group: "Actions",
        label: "Open API docs",
        hint: "FastAPI Swagger reference",
        icon: <BookOpen className="h-4 w-4" aria-hidden="true" />,
        onSelect: () => window.open(API_DOCS_URL, "_blank", "noopener,noreferrer"),
      },
      {
        id: "action:ask",
        group: "Actions",
        label: "Ask Averta a question",
        hint: "Grounded generative-UI analyst",
        icon: <Sparkles className="h-4 w-4" aria-hidden="true" />,
        onSelect: () => navigate("/app/assistant"),
      },
      {
        id: "action:help",
        group: "Actions",
        label: "Keyboard shortcuts",
        hint: "Ctrl/Cmd+K palette, / search, Esc close",
        icon: <CircleHelp className="h-4 w-4" aria-hidden="true" />,
        onSelect: () => push("Ctrl/Cmd+K opens this palette · / opens it too · Esc closes panels"),
      },
      {
        id: "action:github",
        group: "Actions",
        label: "Open GitHub repository",
        hint: "Source code and documentation",
        icon: <Code2 className="h-4 w-4" aria-hidden="true" />,
        onSelect: () => window.open(GITHUB_URL, "_blank", "noopener,noreferrer"),
      },
    ];
    if (!trimmed) return items;
    const needle = trimmed.toLowerCase();
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(needle) ||
        (item.hint ?? "").toLowerCase().includes(needle) ||
        item.group.toLowerCase().includes(needle),
    );
  }, [navigate, onOpenPreferencesHint, push, trimmed]);

  const accountItems = useMemo<PaletteItem[]>(() => {
    if (!isNumeric) return [];
    const items: PaletteItem[] = (accountsQuery.data?.items ?? []).map((account) => ({
      id: `account:${account.account_id}`,
      group: "Accounts",
      label: `Account #${account.account_id}`,
      hint: `${account.plan_code} · ${account.billing_cycle} · ${account.company_size.replace(/_/g, " ")}`,
      icon: <Users className="h-4 w-4" aria-hidden="true" />,
      onSelect: () => navigate(`/app/accounts/${account.account_id}`),
    }));
    items.push({
      id: `account-search:${trimmed}`,
      group: "Accounts",
      label: `View all accounts matching "${trimmed}"`,
      hint: "Open the Accounts workspace with this search",
      icon: <Search className="h-4 w-4" aria-hidden="true" />,
      onSelect: () => navigate(`/app/accounts?search=${encodeURIComponent(trimmed)}`),
    });
    return items;
  }, [accountsQuery.data, isNumeric, navigate, trimmed]);

  const items = useMemo(() => [...accountItems, ...baseItems], [accountItems, baseItems]);

  useEffect(() => {
    setActiveIndex(0);
  }, [trimmed, accountsQuery.data]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  const choose = (item: PaletteItem) => {
    onClose();
    // Let the dialog's focus restoration run before navigation for a clean transition.
    window.setTimeout(() => item.onSelect(), 0);
  };

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => (items.length ? (index + 1) % items.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => (items.length ? (index - 1 + items.length) % items.length : 0));
    } else if (event.key === "Enter" && items[activeIndex]) {
      event.preventDefault();
      choose(items[activeIndex]);
    }
  };

  const groups: Array<{ name: string; items: Array<{ item: PaletteItem; index: number }> }> = [];
  items.forEach((item, index) => {
    const existing = groups.find((group) => group.name === item.group);
    if (existing) existing.items.push({ item, index });
    else groups.push({ name: item.group, items: [{ item, index }] });
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Command palette"
      description="Jump to a page, search accounts by ID, open a preset view, or run an action."
      size="md"
    >
      <div>
        <label htmlFor="command-palette-input" className="sr-only">
          Search pages, accounts and actions
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
            aria-hidden="true"
          />
          <input
            id="command-palette-input"
            data-autofocus
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-results"
            aria-autocomplete="list"
            aria-activedescendant={items[activeIndex] ? `palette-item-${items[activeIndex].id}` : undefined}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="Search pages, account IDs, views and actions..."
            className="av-input h-10 pl-9"
            autoComplete="off"
          />
        </div>

        <div
          ref={listRef}
          id="command-palette-results"
          role="listbox"
          aria-label="Command palette results"
          className="scroll-thin mt-3 max-h-[55vh] space-y-3 overflow-y-auto"
        >
          {isNumeric && accountsQuery.isLoading ? (
            <p className="px-2 py-2 text-xs text-ink-3">Searching accounts...</p>
          ) : null}
          {isNumeric && accountsQuery.isError ? (
            <p role="alert" className="px-2 py-2 text-xs text-risk-high">
              Account search is unavailable right now.
            </p>
          ) : null}
          {groups.map((group) => (
            <div key={group.name}>
              <p className="av-eyebrow px-2 pb-1">{group.name}</p>
              <div className="space-y-0.5">
                {group.items.map(({ item, index }) => {
                  const active = index === activeIndex;
                  return (
                    <button
                      key={item.id}
                      id={`palette-item-${item.id}`}
                      data-index={index}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => choose(item)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors",
                        active ? "bg-muted" : "hover:bg-subtle",
                      )}
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line-subtle bg-surface text-ink-2">
                        {item.icon}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-ink">
                          {item.label}
                        </span>
                        {item.hint ? (
                          <span className="block truncate text-xs text-ink-3">{item.hint}</span>
                        ) : null}
                      </span>
                      {item.group === "Accounts" && item.id.startsWith("account:") ? (
                        <span className="hidden text-xs text-ink-3 sm:inline">Open</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {items.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-ink-3">
              No pages, views, or actions match “{trimmed}”.
            </p>
          ) : null}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line-subtle pt-3 text-[11px] text-ink-3">
          <span><kbd className="av-kbd">↑</kbd> <kbd className="av-kbd">↓</kbd> navigate</span>
          <span><kbd className="av-kbd">Enter</kbd> open</span>
          <span><kbd className="av-kbd">Esc</kbd> close</span>
          <span className="ml-auto">Try an account ID like 12136</span>
        </div>
      </div>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* Topbar                                                                      */
/* -------------------------------------------------------------------------- */

interface Crumb {
  label: string;
  to?: string;
}

function breadcrumbsFor(pathname: string): Crumb[] {
  if (pathname === "/app") return [{ label: "Overview" }];
  if (pathname === "/app/accounts") return [{ label: "Accounts" }];
  if (pathname.startsWith("/app/accounts/")) {
    const id = pathname.split("/")[3] ?? "";
    return [{ label: "Accounts", to: "/app/accounts" }, { label: `Account #${id}` }];
  }
  const matching = APP_NAV.find((item) => item.to !== "/app" && pathname.startsWith(item.to));
  if (matching) return [{ label: matching.label }];
  return [{ label: "Not found" }];
}

/* -------------------------------------------------------------------------- */
/* AppShell                                                                    */
/* -------------------------------------------------------------------------- */

export default function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      const stored = window.localStorage.getItem("averta-sidebar");
      if (stored === "rail") return true;
      if (stored === "expanded") return false;
    } catch {
      // ignore
    }
    return typeof window !== "undefined" && window.innerWidth < 1280;
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: () => apiGet<HealthResponse>("/health"),
    staleTime: 300_000,
  });
  const health = healthQuery.data;

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((value) => !value);
      } else if (event.key === "/" && !typing && !paletteOpen && !mobileOpen) {
        event.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [paletteOpen, mobileOpen]);

  const toggleCollapsed = () => {
    setCollapsed((value) => {
      const next = !value;
      try {
        window.localStorage.setItem("averta-sidebar", next ? "rail" : "expanded");
      } catch {
        // ignore storage issues
      }
      return next;
    });
  };

  const crumbs = breadcrumbsFor(location.pathname);

  const openPreferencesHint = useCallback(() => {
    // Preferences lives in the topbar; trigger it with a gentle DOM click + scroll into view.
    const trigger = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Preferences: theme and density"]',
    );
    trigger?.focus();
    trigger?.click();
  }, []);

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      <a
        href="#app-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[120] focus:rounded-lg focus:bg-elevated focus:px-3 focus:py-2 focus:text-sm focus:shadow-pop"
      >
        Skip to content
      </a>

      <aside
        className="sticky top-0 hidden h-screen shrink-0 flex-col border-r border-line bg-surface lg:flex"
        style={{ width: collapsed ? 60 : 248 }}
        aria-label="Sidebar"
      >
        <SidebarContent collapsed={collapsed} health={health} />
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="absolute -right-3 top-[68px] hidden h-6 w-6 items-center justify-center rounded-full border border-line bg-surface text-ink-2 shadow-xs transition-colors hover:bg-subtle hover:text-ink lg:flex"
        >
          {collapsed ? (
            <PanelLeftOpen className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <PanelLeftClose className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-canvas/90 px-3 backdrop-blur sm:px-5">
          <IconButton
            label="Open navigation"
            className="lg:hidden"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </IconButton>

          <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
            <ol className="flex min-w-0 items-center gap-1.5 text-[13px]">
              {crumbs.map((crumb, index) => (
                <li key={`${crumb.label}-${index}`} className="flex min-w-0 items-center gap-1.5">
                  {index > 0 ? (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden="true" />
                  ) : null}
                  {crumb.to ? (
                    <Link
                      to={crumb.to}
                      className="truncate text-ink-2 transition-colors hover:text-ink"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span
                      className={cn(
                        "truncate",
                        index === crumbs.length - 1 ? "font-medium text-ink" : "text-ink-2",
                      )}
                      aria-current={index === crumbs.length - 1 ? "page" : undefined}
                    >
                      {crumb.label}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </nav>

          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <span
              className="hidden items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-2 md:inline-flex"
              title={
                health
                  ? `Scored snapshot ${health.snapshot_date} · synthetic InsightFlow data`
                  : "Snapshot status unavailable"
              }
            >
              <Database className="h-3 w-3 text-ink-3" aria-hidden="true" />
              <span className="tabular">{health ? `Snapshot ${health.snapshot_date}` : "Snapshot"}</span>
            </span>
            <Link
              to="/app/assistant"
              className="av-btn av-btn-ghost av-btn-sm hidden sm:inline-flex"
              aria-label="Ask Averta"
            >
              <Sparkles className="h-4 w-4 text-brand" aria-hidden="true" />
              Ask Averta
            </Link>
            <IconButton
              label="Ask Averta"
              className="sm:hidden"
              onClick={() => navigate("/app/assistant")}
            >
              <Sparkles className="h-4 w-4 text-brand" aria-hidden="true" />
            </IconButton>
            <PreferencesPopover />
          </div>
        </header>

        <main id="app-main" className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
          <Outlet />
        </main>
      </div>

      <Drawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        title="Navigation"
        widthClass="sm:w-[300px]"
      >
        <div className="-mx-4 -my-4 h-[calc(100%+32px)] sm:-mx-5">
          <SidebarContent
            collapsed={false}
            onNavigate={() => setMobileOpen(false)}
            health={health}
          />
        </div>
      </Drawer>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onOpenPreferencesHint={openPreferencesHint}
      />
    </div>
  );
}

export type { AppNavItem };
export { FlaskConical };
