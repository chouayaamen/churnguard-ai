import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Info,
  Minus,
  RefreshCw,
  X,
} from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

import { cn, RISK_META, type RiskBand } from "../lib/format";

/* -------------------------------------------------------------------------- */
/* Buttons                                                                    */
/* -------------------------------------------------------------------------- */

type ButtonVariant = "primary" | "secondary" | "ghost" | "inverse";
type ButtonSize = "sm" | "md" | "lg";

export function Button({
  variant = "secondary",
  size = "md",
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return (
    <button
      type={type}
      className={cn(
        "av-btn",
        variant === "primary" && "av-btn-primary",
        variant === "secondary" && "av-btn-secondary",
        variant === "ghost" && "av-btn-ghost",
        variant === "inverse" && "av-btn-inverse",
        size === "sm" && "av-btn-sm",
        size === "lg" && "av-btn-lg",
        className,
      )}
      {...props}
    />
  );
}

export function IconButton({
  label,
  className,
  children,
  bordered = false,
  ref,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  bordered?: boolean;
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      className={cn("av-icon-btn", bordered && "av-icon-btn-bordered", className)}
      {...props}
    >
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Badges & risk                                                              */
/* -------------------------------------------------------------------------- */

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "brand" | "high" | "medium" | "low";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "av-pill",
        tone === "brand" && "av-pill-brand",
        tone === "high" && "av-pill-high",
        tone === "medium" && "av-pill-medium",
        tone === "low" && "av-pill-low",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function RiskPill({ band, className }: { band: RiskBand; className?: string }) {
  const meta = RISK_META[band];
  return (
    <span
      className={cn(
        "av-pill",
        band === "high" && "av-pill-high",
        band === "medium" && "av-pill-medium",
        band === "low" && "av-pill-low",
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", meta.dot)} aria-hidden="true" />
      {meta.label}
    </span>
  );
}

export function DeltaChip({
  value,
  goodWhenNegative = true,
  format = "points",
  className,
  label,
}: {
  value: number | null | undefined;
  goodWhenNegative?: boolean;
  format?: "points" | "percent";
  className?: string;
  label?: string;
}) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return <span className="text-xs text-ink-3">-</span>;
  }
  const isZero = Math.abs(value) < 0.00005;
  const isPositive = value > 0;
  const good = goodWhenNegative ? !isPositive : isPositive;
  const Icon = isZero ? Minus : isPositive ? ArrowUpRight : ArrowDownRight;
  const amount =
    format === "points"
      ? `${isPositive ? "+" : isZero ? "" : "−"}${Math.abs(value * 100).toFixed(1)} pts`
      : `${isPositive ? "+" : isZero ? "" : "−"}${Math.abs(value * 100).toFixed(1)}%`;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium tabular",
        isZero
          ? "bg-subtle text-ink-2"
          : good
            ? "bg-risk-low-soft text-risk-low"
            : "bg-risk-high-soft text-risk-high",
        className,
      )}
      title={label}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {amount}
      {label ? <span className="sr-only"> {label}</span> : null}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Cards & headings                                                           */
/* -------------------------------------------------------------------------- */

export function Card({
  children,
  className,
  as: Component = "section",
}: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "article" | "aside";
}) {
  return <Component className={cn("av-card min-w-0", className)}>{children}</Component>;
}

export function SectionHeading({
  title,
  subtitle,
  eyebrow,
  actions,
  level = 2,
  className,
  id,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  eyebrow?: string;
  actions?: ReactNode;
  level?: 2 | 3;
  className?: string;
  id?: string;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <div className={cn("mb-4 flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        {eyebrow ? <p className="av-eyebrow mb-1">{eyebrow}</p> : null}
        <Heading
          id={id}
          className={cn(
            "font-semibold tracking-tight text-ink",
            level === 2 ? "text-[16px] leading-6" : "text-[14px] leading-5",
          )}
        >
          {title}
        </Heading>
        {subtitle ? (
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-ink-2">{subtitle}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function KpiCard({
  label,
  value,
  sub,
  delta,
  deltaLabel,
  deltaGoodWhenNegative = true,
  info,
  loading = false,
  className,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  delta?: number | null;
  deltaLabel?: string;
  deltaGoodWhenNegative?: boolean;
  info?: string;
  loading?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("av-card min-w-0 p-4", className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="av-eyebrow leading-4">{label}</p>
        {info ? (
          <span title={info} className="text-ink-3">
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">{info}</span>
          </span>
        ) : null}
      </div>
      {loading ? (
        <Skeleton className="mt-3 h-8 w-28" />
      ) : (
        <p className="mt-2 text-[28px] font-semibold leading-8 tracking-tight text-ink tabular">
          {value}
        </p>
      )}
      {sub || delta !== undefined ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-2">
          {delta !== undefined ? (
            <DeltaChip value={delta} goodWhenNegative={deltaGoodWhenNegative} />
          ) : null}
          {sub ? <span className="min-w-0">{sub}</span> : null}
          {deltaLabel ? <span className="sr-only">{deltaLabel}</span> : null}
        </div>
      ) : null}
    </div>
  );
}

export function StatTile({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("av-card-subtle min-w-0 p-3", className)}>
      <p className="av-eyebrow leading-4">{label}</p>
      <p className="mt-1.5 text-lg font-semibold leading-6 tracking-tight text-ink tabular">
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs leading-relaxed text-ink-2">{hint}</p> : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* States                                                                     */
/* -------------------------------------------------------------------------- */

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div className={cn("av-skeleton", className)} style={style} aria-hidden="true" />;
}

export function LoadingCards({ count = 4, className }: { count?: number; className?: string }) {
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2 xl:grid-cols-4", className)} aria-busy="true">
      <span className="sr-only">Loading...</span>
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="av-card p-4">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-4 h-8 w-32" />
          <Skeleton className="mt-3 h-3 w-40" />
        </div>
      ))}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
  className,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "rounded-xl border border-rose-200 bg-risk-high-soft p-4 dark:border-rose-900/60",
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-risk-high" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">{title}</p>
          <p className="mt-1 break-words text-xs leading-relaxed text-ink-2">{message}</p>
          {onRetry ? (
            <button type="button" onClick={onRetry} className="av-btn av-btn-secondary av-btn-sm mt-3">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  message,
  action,
  icon,
  className,
}: {
  title: string;
  message: string;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center px-4 py-10 text-center", className)}>
      {icon ? (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-subtle text-ink-2">
          {icon}
        </div>
      ) : null}
      <p className="text-sm font-semibold text-ink">{title}</p>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-2">{message}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function InfoNote({
  children,
  tone = "neutral",
  className,
  icon,
}: {
  children: ReactNode;
  tone?: "neutral" | "info" | "warning" | "risk" | "success";
  className?: string;
  icon?: ReactNode;
}) {
  const toneClass: Record<string, string> = {
    neutral: "border-line bg-subtle text-ink-2",
    info: "border-brand-border bg-brand-soft text-ink-2",
    warning: "border-risk-medium-border bg-risk-medium-soft text-ink-2",
    risk: "border-risk-high-border bg-risk-high-soft text-ink-2",
    success: "border-risk-low-border bg-risk-low-soft text-ink-2",
  };
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs leading-relaxed",
        toneClass[tone],
        className,
      )}
    >
      <span className="mt-0.5 shrink-0 text-current" aria-hidden="true">
        {icon ?? <Info className="h-3.5 w-3.5" />}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Form fields                                                                */
/* -------------------------------------------------------------------------- */

export function SelectField({
  label,
  value,
  onChange,
  options,
  className,
  hideLabel = false,
  ariaLabel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  className?: string;
  hideLabel?: boolean;
  ariaLabel?: string;
}) {
  const id = useId();
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "av-label"}>
        {label}
      </label>
      <select
        id={id}
        className="av-select"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={ariaLabel}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function RangeField({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
  hint,
  className,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
  hint?: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("min-w-0", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-xs font-medium text-ink-2">
          {label}
        </label>
        <span className="text-xs font-semibold text-ink tabular">{display}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-2 h-5 w-full cursor-pointer accent-[var(--av-accent)]"
        aria-valuetext={display}
      />
      {hint ? <p className="mt-1 text-[11px] leading-relaxed text-ink-3">{hint}</p> : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Tabs                                                                       */
/* -------------------------------------------------------------------------- */

export interface TabOption<T extends string> {
  value: T;
  label: string;
  count?: number | string;
}

export function Tabs<T extends string>({
  value,
  onChange,
  options,
  idBase,
  ariaLabel,
  variant = "underline",
  className,
  panels = false,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<TabOption<T>>;
  idBase: string;
  ariaLabel: string;
  variant?: "underline" | "pill";
  className?: string;
  /** Set true only when a matching tabpanel id exists for every option. */
  panels?: boolean;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % options.length;
    if (event.key === "ArrowLeft") nextIndex = (index - 1 + options.length) % options.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = options.length - 1;
    if (nextIndex !== null) {
      event.preventDefault();
      onChange(options[nextIndex].value);
      refs.current[nextIndex]?.focus();
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        variant === "underline"
          ? "scroll-thin flex gap-1 overflow-x-auto border-b border-line"
          : "scroll-thin inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-line bg-subtle p-1",
        className,
      )}
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`${idBase}-tab-${option.value}`}
            aria-selected={selected}
            aria-controls={panels ? `${idBase}-panel-${option.value}` : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px] font-medium transition-colors",
              variant === "underline"
                ? cn(
                    "-mb-px border-b-2 px-3 py-2.5",
                    selected
                      ? "border-brand text-ink"
                      : "border-transparent text-ink-2 hover:border-line-strong hover:text-ink",
                  )
                : cn(
                    "rounded-md px-3 py-1.5",
                    selected
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-2 hover:text-ink",
                  ),
            )}
          >
            {option.label}
            {option.count !== undefined ? (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[11px] leading-none tabular",
                  selected ? "bg-subtle text-ink-2" : "bg-muted text-ink-3",
                )}
              >
                {option.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Overlays: Dialog, Drawer, focus trap                                       */
/* -------------------------------------------------------------------------- */

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function useOverlay(open: boolean, onClose: () => void, ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const bodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusFirst = window.requestAnimationFrame(() => {
      const root = ref.current;
      if (!root) return;
      const target =
        root.querySelector<HTMLElement>("[data-autofocus]") ??
        root.querySelector<HTMLElement>(FOCUSABLE) ??
        root;
      target.focus({ preventScroll: true });
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const root = ref.current;
      if (!root) return;
      const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (item) => item.getAttribute("aria-hidden") !== "true" && item.tabIndex !== -1,
      );
      if (!items.length) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === root)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(focusFirst);
      document.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = bodyOverflow;
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [open, onClose, ref]);
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useOverlay(open, onClose, ref);
  if (!open) return null;
  const maxWidth = {
    sm: "max-w-md",
    md: "max-w-xl",
    lg: "max-w-3xl",
    xl: "max-w-5xl",
  }[size];
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center p-0 sm:items-center sm:p-6">
      <div
        className="absolute inset-0 bg-[var(--av-overlay)] backdrop-blur-[2px] av-animate-fade"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          "av-animate-pop relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl border border-line bg-elevated shadow-dialog sm:rounded-xl",
          maxWidth,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line-subtle px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold tracking-tight text-ink">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-0.5 text-xs leading-relaxed text-ink-2">
                {description}
              </p>
            ) : null}
          </div>
          <IconButton label="Close dialog" onClick={onClose} className="-mr-1 -mt-1">
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-subtle bg-subtle px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({
  open,
  onClose,
  title,
  headerExtra,
  children,
  footer,
  widthClass = "sm:w-[460px]",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  headerExtra?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  widthClass?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useOverlay(open, onClose, ref);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex justify-end">
      <div
        className="absolute inset-0 bg-[var(--av-overlay)] backdrop-blur-[2px] av-animate-fade"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          "av-animate-drawer relative z-10 flex h-full w-full flex-col border-l border-line bg-surface shadow-dialog",
          widthClass,
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line-subtle px-4 py-3 sm:px-5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id={titleId} className="truncate text-base font-semibold tracking-tight text-ink">
                {title}
              </h2>
              {headerExtra}
            </div>
          </div>
          <IconButton label="Close panel" onClick={onClose} className="-mr-1 -mt-1">
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
        {footer ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle bg-subtle px-4 py-3 sm:px-5">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

/* -------------------------------------------------------------------------- */
/* Toasts                                                                     */
/* -------------------------------------------------------------------------- */

type ToastTone = "default" | "success" | "error";
interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}
interface ToastContextValue {
  push: (message: string, tone?: ToastTone) => void;
}
const ToastContext = createContext<ToastContextValue>({ push: () => undefined });

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);
  const push = useCallback((message: string, tone: ToastTone = "default") => {
    counter.current += 1;
    const id = counter.current;
    setToasts((current) => [...current.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 4200);
  }, []);
  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      {createPortal(
        <div
          className="pointer-events-none fixed inset-x-0 bottom-4 z-[110] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-5 sm:items-end"
          aria-live="polite"
          aria-atomic="false"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              role="status"
              className={cn(
                "av-animate-pop pointer-events-auto flex max-w-sm items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium shadow-pop",
                toast.tone === "error"
                  ? "border-risk-high-border bg-elevated text-ink"
                  : "border-line bg-elevated text-ink",
              )}
            >
              {toast.tone === "success" ? (
                <Check className="h-3.5 w-3.5 text-risk-low" aria-hidden="true" />
              ) : null}
              {toast.message}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

/* -------------------------------------------------------------------------- */
/* Misc                                                                       */
/* -------------------------------------------------------------------------- */

export function PageHeader({
  title,
  subtitle,
  actions,
  meta,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-5 flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold leading-7 tracking-[-0.015em] text-ink">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-ink-2">{subtitle}</p>
        ) : null}
        {meta ? <div className="mt-2 flex flex-wrap items-center gap-2">{meta}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent",
        className,
      )}
      aria-hidden="true"
    />
  );
}
