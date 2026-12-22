import { lazy, Suspense, useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";

import MarketingLayout from "./components/MarketingLayout";
import AppShell from "./components/Shell";
import { Spinner, ToastProvider } from "./components/ui";
import Home from "./pages/marketing/Home";

/* Secondary marketing pages + all app pages are lazy-loaded: Recharts and OpenUI stay out of
   the initial bundle, and the landing page ships with only what it needs. */
const Product = lazy(() => import("./pages/marketing/Product"));
const ModelData = lazy(() => import("./pages/marketing/ModelData"));
const About = lazy(() => import("./pages/marketing/About"));
const Updates = lazy(() => import("./pages/marketing/Updates"));
const MarketingNotFound = lazy(() => import("./pages/marketing/MarketingNotFound"));
const RevenueCommandCenter = lazy(() => import("./pages/RevenueCommandCenter"));
const AccountsExplorer = lazy(() => import("./pages/AccountsExplorer"));
const AccountDetail = lazy(() => import("./pages/AccountDetail"));
const Cohorts = lazy(() => import("./pages/Cohorts"));
const ModelLab = lazy(() => import("./pages/ModelLab"));
const Assistant = lazy(() => import("./pages/Assistant"));
const AppNotFound = lazy(() => import("./pages/AppNotFound"));

function RouteScroll() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [pathname]);
  return null;
}

function LegacyRedirect() {
  const location = useLocation();
  return <Navigate to={`/app${location.pathname}${location.search}${location.hash}`} replace />;
}

function RouteFallback() {
  return (
    <div
      className="flex min-h-[60vh] items-center justify-center gap-2 bg-canvas text-sm text-ink-2"
      role="status"
      aria-live="polite"
    >
      <Spinner className="text-brand" /> Loading workspace...
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <RouteScroll />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          {/* Public marketing site */}
          <Route element={<MarketingLayout />}>
            <Route path="/" element={<Home />} />
            <Route path="/product" element={<Product />} />
            <Route path="/model-and-data" element={<ModelData />} />
            <Route path="/about" element={<About />} />
            <Route path="/updates" element={<Updates />} />
          </Route>

          {/* Read-only application workspace */}
          <Route path="/app" element={<AppShell />}>
            <Route index element={<RevenueCommandCenter />} />
            <Route path="accounts" element={<AccountsExplorer />} />
            <Route path="accounts/:accountId" element={<AccountDetail />} />
            <Route path="cohorts" element={<Cohorts />} />
            <Route path="model" element={<ModelLab />} />
            <Route path="assistant" element={<Assistant />} />
            <Route path="*" element={<AppNotFound />} />
          </Route>

          {/* Demo shortcut + legacy client-side redirects (server handles HTML navigations in prod) */}
          <Route path="/demo" element={<Navigate to="/app" replace />} />
          <Route path="/accounts" element={<LegacyRedirect />} />
          <Route path="/accounts/:accountId" element={<LegacyRedirect />} />
          <Route path="/cohorts" element={<LegacyRedirect />} />
          <Route path="/model" element={<LegacyRedirect />} />
          <Route path="/assistant" element={<LegacyRedirect />} />

          {/* Unknown marketing/public paths */}
          <Route element={<MarketingLayout />}>
            <Route path="*" element={<MarketingNotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </ToastProvider>
  );
}
