import { ArrowRight, Compass } from "lucide-react";
import { Link } from "react-router-dom";

import { Eyebrow } from "../../components/MarketingBits";
import { usePageMeta } from "../../lib/usePageMeta";

export default function MarketingNotFound() {
  usePageMeta("Page not found - Averta");
  return (
    <section className="mk-grid-lines bg-mk-paper-soft">
      <div className="mk-container flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-mk-guide bg-white text-mk-teal">
          <Compass className="h-5 w-5" aria-hidden="true" />
        </span>
        <Eyebrow className="mt-5">404</Eyebrow>
        <h1 className="mk-h2 mt-3 text-mk-navy">Page not found.</h1>
        <p className="mt-4 max-w-md text-[15px] leading-relaxed text-mk-slate">
          The page you were looking for does not exist or has moved. Try the product overview, or
          jump straight into the live demo.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link to="/app" className="av-btn av-btn-primary av-btn-lg max-sm:w-full">
            Open live demo <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link to="/" className="av-btn av-btn-secondary av-btn-lg max-sm:w-full">
            Back to home
          </Link>
          <Link to="/product" className="av-btn av-btn-secondary av-btn-lg max-sm:w-full">
            Product overview
          </Link>
        </div>
      </div>
    </section>
  );
}
