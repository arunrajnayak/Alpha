import { useState } from "react";
import ResearchDashboard from "./components/ResearchDashboard";
import TopTenSlideshow from "./components/TopTenSlideshow";

export default function App() {
  const [pageMode, setPageMode] = useState("slideshow"); // "slideshow" | "research"

  return (
    <div className="min-h-screen bg-app-bg text-text-primary font-sans flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-card/95 backdrop-blur border-b border-border-subtle px-6 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="text-accent font-mono text-lg font-bold" aria-hidden="true">▲</span>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-text-primary">
              Alpha Momentum Backtest &amp; Research
            </h1>
            <p className="text-[11px] text-text-muted">
              NSE Bhavcopy (2000–2026) · 5,170 ISINs · 32 Clean Strategies (≥25 Stocks) · Strict BE60 + C2C + ±5% Hygiene Verified
            </p>
          </div>
        </div>

        <nav aria-label="Primary sections" className="flex items-center gap-1 border-b border-transparent">
          <div role="tablist" aria-label="Backtest views" className="flex items-center gap-2">
            <button
              type="button"
              role="tab"
              id="tab-slideshow"
              aria-selected={pageMode === "slideshow"}
              onClick={() => setPageMode("slideshow")}
              className={`nav-tab px-3.5 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                pageMode === "slideshow" ? "text-accent" : "text-text-muted hover:text-text-primary"
              }`}
            >
              Top 10 Slideshow
            </button>
            <button
              type="button"
              role="tab"
              id="tab-research"
              aria-selected={pageMode === "research"}
              onClick={() => setPageMode("research")}
              className={`nav-tab px-3.5 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                pageMode === "research" ? "text-accent" : "text-text-muted hover:text-text-primary"
              }`}
            >
              Research &amp; Pareto (2000–2026)
            </button>
          </div>
        </nav>
      </header>

      {/* Main Content */}
      {pageMode === "slideshow" ? (
        <main role="tabpanel" aria-labelledby="tab-slideshow" className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-5">
          <TopTenSlideshow onOpenResearch={() => setPageMode("research")} />
        </main>
      ) : (
        <main role="tabpanel" aria-labelledby="tab-research" className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6">
          <ResearchDashboard />
        </main>
      )}
    </div>
  );
}
