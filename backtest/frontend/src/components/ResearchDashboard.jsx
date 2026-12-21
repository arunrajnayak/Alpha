import { useMemo, useState } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  ScatterChart, Scatter, ZAxis, Legend, Cell, Line, ComposedChart,
} from "recharts";
import churnData from "../data/churn_cagr_results.json";
import fullHistoryData from "../data/full_history_2000_2026_results.json";
import experimentData from "../data/experiment_results.json";
import universeVolumeData from "../data/universe_volume_results.json";
import hygieneData from "../data/hygiene_clean_results.json";
import { CATEGORY_META, friendlyName, getCategory, getCadence, to26yLabel } from "../utils/strategyMeta";
import { RichScatterTooltip, RichBarTooltip, StrategyInfoTrigger } from "./StrategyTooltip";

const KEY_26Y_PREFIXES = [
  "Current Live",
  "Classic BT",
  "Raw | BW | R>50 | Caps",
  "Z3 | W | R>50 | Caps",
  "Z3 | BW | Caps + NIFTY 150DMA",
  "ResidZ | W | R>50 | Caps",
  "ResidZ | W | Caps + NIFTY 150DMA",
  "ResidZ | BW | R>50 | Caps",
  "ResidZ | BW | Caps + NIFTY 150DMA",
  "ResidZ | BW | NIFTY 200DMA",
  "ResidZ | BW | R>60 | OR",
  "ResidZ | M | MinHold8w",
];

const textCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function VerdictCard({ badge, badgeClass, headline, plainTitle, metric, metricSub, bullets, strategy }) {
  return (
    <div className="bg-card border border-border-subtle rounded-xl p-4 flex flex-col justify-between gap-3">
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className={`inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${badgeClass}`}>
            {badge}
          </span>
          {strategy && <StrategyInfoTrigger strategy={strategy} align="left" />}
        </div>
        <h3 className="text-sm font-semibold text-text-primary leading-snug">{headline}</h3>
        <p className="text-[11px] font-mono text-text-muted mt-0.5">{plainTitle}</p>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-bold font-mono text-text-primary">{metric}</span>
        <span className="text-xs text-text-muted">{metricSub}</span>
      </div>
      <ul className="space-y-1 pt-2 border-t border-border-subtle/70 text-[11px]">
        {bullets.map(([k, v, cls]) => (
          <li key={k} className="flex items-center justify-between gap-2">
            <span className="text-text-muted">{k}</span>
            <span className={`font-mono font-medium ${cls || "text-text-primary"}`}>{v}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ResearchDashboard() {
  const [viewMode, setViewMode] = useState("simple"); // "simple" | "audit"
  const [scatterScope, setScatterScope] = useState("all"); // "all" | "pareto"
  const [cadenceFilter, setCadenceFilter] = useState("all"); // "all" | "Weekly" | "Biweekly" | "Monthly"
  const [dimTab, setDimTab] = useState("cadence"); // "cadence" | "regime" | "ranking" | "churn_sizing"
  const [eraUniverse, setEraUniverse] = useState("top750"); // "top750" | "static1500" | "stress2x"
  const [eraView, setEraView] = useState("key9"); // "key9" | "all32" | "subperiods"
  const [tableDataset, setTableDataset] = useState("dual32"); // "dual32" | "modern32" | "full_top750" | "full_static" | "full_2x"
  const [searchQuery, setSearchQuery] = useState("");
  const [sortConfig, setSortConfig] = useState({ key: "cagr", dir: "desc" });

  const paretoLabelSet = useMemo(() => new Set(churnData.pareto.map((p) => p.label)), []);

  const byLabel = useMemo(() => {
    const m = {};
    for (const r of churnData.results) m[r.label] = r;
    return m;
  }, []);

  // ── 1. Pareto Scatter Data (24 Clean >=25-Stock Strategies) ──
  const scatterGroups = useMemo(() => {
    const filtered = churnData.results.filter((r) => {
      if (scatterScope === "pareto" && !paretoLabelSet.has(r.label)) return false;
      if (cadenceFilter !== "all" && getCadence(r) !== cadenceFilter) return false;
      return true;
    });

    const buckets = {
      baseline: [],
      cadence_matrix: [],
      portfolio_sizing: [],
      regime_protection: [],
      exit_tax_churn: [],
      hybrid_combos: [],
    };
    for (const r of filtered) {
      const cat = getCategory(r);
      (buckets[cat] || buckets.cadence_matrix).push({
        ...r,
        bubbleSize: Math.max(75, Math.round(r.calmar * 185)),
      });
    }
    return buckets;
  }, [scatterScope, cadenceFilter, paretoLabelSet]);

  const paretoLine = useMemo(() => {
    return churnData.pareto.map((p) => ({
      ...p,
      bubbleSize: Math.max(95, Math.round(p.calmar * 195)),
    }));
  }, []);

  // ── 2. Step 2: Question-Driven Lever Tabs (Using Only Clean 24) ──
  const cadenceData = useMemo(() => {
    const picks = [
      ["25 Stocks (Weekly)", "ResidZ | W | R>50 | Caps(15%,5s)"],
      ["25 Stocks (Biweekly)", "ResidZ | BW | R>50 | Caps(15%,5s)"],
      ["25 Stocks (Monthly)", "ResidZ | M | R>50 | Caps(15%,5s)"],
      ["MinHold 8w (Weekly)", "ResidZ | W | MinHold8w | Caps"],
      ["MinHold 8w (Biweekly)", "ResidZ | BW | MinHold8w | Caps"],
      ["MinHold 8w (Monthly)", "ResidZ | M | MinHold8w | Caps"],
      ["Exit >60 (Weekly Caps)", "ResidZ | W | R>60 | Caps(15%,5s)"],
      ["Exit >60 (BW OR)", "ResidZ | BW | R>60 | OR"],
      ["Exit >60 (Monthly OR)", "ResidZ | M | R>60 | OR"],
      ["TightCaps 10% (W)", "ResidZ | W | TightCaps(10%,4s)"],
      ["TightCaps 10% (BW)", "ResidZ | BW | TightCaps(10%,4s)"],
      ["NIFTY 150DMA (W)", "ResidZ | W | Caps + NIFTY 150DMA"],
      ["NIFTY 150DMA (BW)", "ResidZ | BW | Caps + NIFTY 150DMA"],
    ];
    return picks
      .map(([short, lbl]) => {
        const r = byLabel[lbl];
        if (!r) return null;
        return {
          name: short,
          "Yearly Return %": r.cagr,
          "Worst Drop %": Math.abs(r.maxDrawdown),
          "Yearly Churn %": r.annualTurnoverPct,
          meta: r,
        };
      })
      .filter(Boolean);
  }, [byLabel]);

  const regimeData = useMemo(() => {
    const picks = [
      ["Current Live (25%DD)", "Current Live (W | R>70 | 200D | 25%DD)"],
      ["Unhedged BW Caps", "ResidZ | BW | R>50 | Caps(15%,5s)"],
      ["NIFTY 50DMA (BW)", "ResidZ | BW | Caps + NIFTY 50DMA"],
      ["NIFTY 150DMA (BW)", "ResidZ | BW | Caps + NIFTY 150DMA"],
      ["NIFTY 150DMA (W)", "ResidZ | W | Caps + NIFTY 150DMA"],
      ["NIFTY 200DMA (BW)", "ResidZ | BW | Caps + NIFTY 200DMA"],
    ];
    return picks
      .map(([short, lbl]) => {
        const r = byLabel[lbl];
        if (!r) return null;
        return {
          name: short,
          "Yearly Return %": r.cagr,
          "Worst Drop %": Math.abs(r.maxDrawdown),
          "Calmar Score": r.calmar,
          meta: r,
        };
      })
      .filter(Boolean);
  }, [byLabel]);

  const rankingData = useMemo(() => {
    const picks = [
      ["Raw BW Caps", "Raw | BW | R>50 | Caps(15%,5s)"],
      ["Z3 BW Caps", "Z3 | BW | R>50 | Caps(15%,5s)"],
      ["Hybrid 30/70 BW", "Hybrid(30Z+70RZ) | BW | R>50 | Caps"],
      ["ResidZ BW Caps", "ResidZ | BW | R>50 | Caps(15%,5s)"],
      ["Raw W Classic", "Classic BT (W | R>50 | OR-Rescue)"],
      ["Z3 W Caps", "Z3 | W | R>50 | Caps(15%,5s)"],
      ["Hybrid 50/50 W", "Hybrid(50Z+50RZ) | W | R>50 | Caps"],
      ["ResidZ W Caps", "ResidZ | W | R>50 | Caps(15%,5s)"],
      ["Z3 M MinHold8w", "Z3 | M | MinHold8w | Caps"],
      ["ResidZ M MinHold8w", "ResidZ | M | MinHold8w | Caps"],
    ];
    return picks
      .map(([short, lbl]) => {
        const r = byLabel[lbl];
        if (!r) return null;
        return {
          name: short,
          "Yearly Return %": r.cagr,
          "Worst Drop %": Math.abs(r.maxDrawdown),
          "Yearly Churn %": r.annualTurnoverPct,
          meta: r,
        };
      })
      .filter(Boolean);
  }, [byLabel]);

  const churnSizingData = useMemo(() => {
    const picks = [
      ["BW Caps 15% (Base)", "ResidZ | BW | R>50 | Caps(15%,5s)"],
      ["BW TightCaps 10%", "ResidZ | BW | TightCaps(10%,4s)"],
      ["BW Inv-Vol Sizing", "ResidZ | BW | InvVol | Caps"],
      ["BW 30 Stocks", "ResidZ | BW | N=30 | Caps(12%,6s)"],
      ["BW MinHold 8w", "ResidZ | BW | MinHold8w | Caps"],
      ["Monthly MinHold 8w", "ResidZ | M | MinHold8w | Caps"],
      ["Monthly MinHold 12w", "ResidZ | M | MinHold12w | Caps"],
      ["Monthly Exit >60", "ResidZ | M | R>60 | OR"],
      ["Monthly Exit >75", "ResidZ | M | R>75 | Caps"],
    ];
    return picks
      .map(([short, lbl]) => {
        const r = byLabel[lbl];
        if (!r) return null;
        return {
          name: short,
          "Yearly Return %": r.cagr,
          "Worst Drop %": Math.abs(r.maxDrawdown),
          "Yearly Churn %": r.annualTurnoverPct,
          meta: r,
        };
      })
      .filter(Boolean);
  }, [byLabel]);

  // ── 3. Audit & Exit Isolation Data ──
  const auditBars = useMemo(() => {
    const mapShort = (lbl) => {
      if (lbl.startsWith("0.")) return "Old Upstox (Survivor Bias)";
      if (lbl.startsWith("1a.")) return "Clean NSE (Matched Dates)";
      if (lbl.startsWith("1b.")) return "Clean NSE (Pre-Tax)";
      if (lbl.startsWith("2.")) return "Clean + Tax & Slippage";
      if (lbl.startsWith("3.")) return "Current Live Rules";
      return lbl;
    };
    return (experimentData.audit || []).map((r) => ({
      name: mapShort(r.label),
      "Yearly Return %": r.cagr,
      "Worst Drop %": Math.abs(r.maxDrawdown),
    }));
  }, []);

  const isolationBars = useMemo(() => {
    const src = churnData.exit_isolation || churnData.results;
    return src.map((r) => ({
      name: r.label
        .replace("Current Live (W | R>70 | 200D | 25%DD)", "Live (25% Stop)")
        .replace("Current Live + ", "Live + ")
        .replace("Current Live | ", "Live + ")
        .replace("Iso: Weekly | ", "")
        .replace("Classic BT (W | R>50 | OR-Rescue)", "Classic BT (OR)"),
      "Yearly Return %": r.cagr,
      "Yearly Churn %": r.annualTurnoverPct,
      meta: r,
    }));
  }, []);

  // ── 4. 26-Year Survival Chart Data (All 24 Match!) ──
  const fullSource = useMemo(() => {
    if (eraUniverse === "top750") return fullHistoryData.results_topn;
    if (eraUniverse === "stress2x") return fullHistoryData.results_2x;
    return fullHistoryData.results_1x;
  }, [eraUniverse]);

  const fullKeyCount = useMemo(
    () => fullSource.filter((r) => KEY_26Y_PREFIXES.some((p) => r.label.startsWith(p))).length,
    [fullSource]
  );

  const fullSummaryBars = useMemo(() => {
    const list =
      eraView === "key9"
        ? fullSource.filter((r) => KEY_26Y_PREFIXES.some((p) => r.label.startsWith(p)))
        : fullSource;
    return [...list]
      .sort((a, b) => b.calmar - a.calmar)
      .map((r) => ({
        name:
          eraView === "key9"
            ? friendlyName(r.label)
                .replace("Biweekly · ResidZ · 25 Stocks · Caps", "BW ResidZ Caps")
                .replace("Weekly · ResidZ · 25 Stocks · Caps", "W ResidZ Caps")
                .replace("Weekly · Z-Score · 25 Stocks · Caps", "W Z3 Caps")
                .replace("Biweekly · Raw Sharpe · 25 Stocks · Caps", "BW Raw Caps")
                .replace("Biweekly · Z-Score + NIFTY 150DMA", "BW Z3 150DMA")
                .replace("Classic Backtest (Weekly · Raw Sharpe)", "Classic Raw (W)")
                .replace("Current Live Rules (Weekly · 25% Stop)", "Current Live")
                .replace("NIFTY 150DMA Crash Shield", "150DMA Shield")
                .replace("NIFTY 200DMA Crash Shield", "200DMA Shield")
                .replace("Biweekly + ", "BW ")
                .replace("Weekly + ", "W ")
                .replace("Biweekly · ", "BW ")
                .replace("Monthly · ", "M ")
            : r.label
                .replace("Current Live (W|R>70|200D|25%DD)", "Current Live")
                .replace("Classic BT (W|R>50|OR)", "Classic BT")
                .replace("ResidZ | ", "RZ ")
                .replace("Caps + NIFTY ", "NIFTY ")
                .replace(" | R>50 | Caps(15%,5s)", "")
                .replace(" | Caps(12%,6s)", "")
                .replace(" | Caps", "")
                .replaceAll(" | ", " "),
        "26y Return %": r.cagr,
        "26y Worst Drop %": Math.abs(r.maxDrawdown),
        "2003–08 (incl. GFC)": r.p_03_08?.cagr ?? 0,
        meta: r,
      }));
  }, [fullSource, eraView]);

  const eraChartData = useMemo(() => {
    const pick = [
      { key: "Current Live", match: "Current Live" },
      { key: "Weekly 25 Stocks", match: "ResidZ | W | R>50 | Caps" },
      { key: "Biweekly 25 Stocks", match: "ResidZ | BW | R>50 | Caps" },
      { key: "NIFTY 150DMA (BW)", match: "ResidZ | BW | Caps + NIFTY 150DMA" },
      { key: "NIFTY 200DMA (BW)", match: "ResidZ | BW | NIFTY 200DMA" },
    ];
    const periods = [
      { id: "p_03_08", label: "2003–08 (incl. GFC)" },
      { id: "p_09_15", label: "2009–15 (Chop)" },
      { id: "p_16_20", label: "2016–20 (COVID)" },
      { id: "p_21_26", label: "2021–26 (Recent)" },
    ];
    return periods.map((p) => {
      const row = { era: p.label };
      for (const cfg of pick) {
        const found = fullSource.find((s) => s.label.startsWith(cfg.match));
        row[cfg.key] = found?.[p.id]?.cagr ?? 0;
      }
      return row;
    });
  }, [fullSource]);

  // ── 5. 1x vs 2x Slippage Stress + IC Quartiles ──
  const slippageStressData = useMemo(() => {
    const shortMap = {
      "Current Live (W | R>70 | 200D | ": "Current Live",
      "Classic BT (W | R>50 | OR-Rescue": "Classic BT",
      "ResidZ | W | R>50 | Caps(15%,5s)": "Weekly Caps",
      "ResidZ | BW | R>50 | Caps(15%,5s": "Biweekly Caps",
      "ResidZ | BW | R>50 | OR": "Biweekly OR",
      "ResidZ | M | R>60 | OR": "Monthly R>60",
      "ResidZ | M | R>50 | Caps(15%,5s)": "Monthly Caps",
      "ResidZ | BW | InvVol | Caps": "BW Inverse-Vol",
      "ResidZ | M | MinHold8w | Caps": "Monthly 8w Hold",
      "ResidZ | M | R>75 | Caps": "Monthly R>75",
      "ResidZ | W | MinHold8w | Caps": "Weekly 8w Hold",
      "ResidZ | W | Caps + NIFTY 150DMA": "W + NIFTY 150D",
      "Hybrid(50Z+50RZ) | BW | R>50 | Caps": "Hybrid 50/50 BW",
      "Raw | BW | R>50 | Caps(15%,5s)": "Raw BW Caps",
      "Z3 | BW | MinHold8w | Caps": "Z3 BW 8w Hold",
      "Z3 | BW | R>50 | Caps(15%,5s)": "Z3 BW Caps",
    };
    const seen = new Set();
    const out = [];
    for (const s of churnData.stress_2x || []) {
      const cleanName = s.label.replace("2xSlip: ", "");
      const displayName = shortMap[cleanName] || cleanName;
      if (seen.has(displayName)) continue;
      seen.add(displayName);
      out.push({
        name: displayName,
        "1× Realistic Slippage": s.cagr1x,
        "2× Harsh Slippage": s.cagr,
        meta: s,
      });
    }
    return out;
  }, []);

  const universeVolumeBars = useMemo(() => {
    return (universeVolumeData.kept || []).map((r) => ({
      name: r.label
        .replace("Mcap ≥ ₹", "≥₹")
        .replace(" | ", " · ")
        .replace(" med ≥ ", " "),
      "Yearly Return %": r.cagr,
      "Worst Drop %": Math.abs(r.maxDrawdown),
      "Calmar Score": r.calmar,
    }));
  }, []);

  const hygieneCompareBars = useMemo(() => {
    const noneMap = Object.fromEntries((hygieneData.modern_hyg_none || []).map((r) => [r.label, r]));
    const rebMap = Object.fromEntries((hygieneData.modern_hyg_rebalance || []).map((r) => [r.label, r]));
    const immMap = Object.fromEntries((hygieneData.modern_hyg_immediate || []).map((r) => [r.label, r]));
    const shortLabels = [
      ["Hybrid 30/70 BW", "Hybrid(30Z+70RZ) | BW | R>50 | Caps"],
      ["ResidZ M 12w", "ResidZ | M | MinHold12w | Caps"],
      ["ResidZ M 8w", "ResidZ | M | MinHold8w | Caps"],
      ["ResidZ BW Caps", "ResidZ | BW | R>50 | Caps(15%,5s)"],
      ["ResidZ W Caps", "ResidZ | W | R>50 | Caps(15%,5s)"],
      ["Z3 W Caps", "Z3 | W | R>50 | Caps(15%,5s)"],
      ["ResidZ BW 8w", "ResidZ | BW | MinHold8w | Caps"],
      ["Current Live", "Current Live (W | R>70 | 200D | 25%DD)"],
      ["NIFTY 150DMA", "ResidZ | BW | Caps + NIFTY 150DMA"],
    ];
    return shortLabels
      .map(([short, lbl]) => {
        const n = noneMap[lbl];
        if (!n) return null;
        return {
          name: short,
          "Keep Held (New Only)": n.cagr,
          "Exit Next Rebalance": rebMap[lbl]?.cagr ?? 0,
          "Exit Immediate": immMap[lbl]?.cagr ?? 0,
        };
      })
      .filter(Boolean);
  }, []);

  const hygieneSummaryRows = useMemo(() => {
    const mNone = Object.fromEntries((hygieneData.modern_hyg_none || []).map((r) => [r.label, r]));
    const tNone = Object.fromEntries((hygieneData.full_top750_hyg_none || []).map((r) => [r.label, r]));
    const tReb = Object.fromEntries((hygieneData.full_top750_hyg_rebalance || []).map((r) => [r.label, r]));
    return (hygieneData.full_top750_hyg_none || [])
      .map((r) => ({
        label: r.label
          .replace("Current Live (W | R>70 | 200D | 25%DD)", "Current Live")
          .replace(" | R>50 | Caps(15%,5s)", " Caps")
          .replace(" | Caps", ""),
        rawLabel: r.label,
        cagr11: mNone[r.label]?.cagr ?? null,
        dd11: mNone[r.label]?.maxDrawdown ?? null,
        cal11: mNone[r.label]?.calmar ?? null,
        turn11: mNone[r.label]?.annualTurnoverPct ?? null,
        cagr26: tNone[r.label]?.cagr ?? null,
        dd26: tNone[r.label]?.maxDrawdown ?? null,
        cal26: tNone[r.label]?.calmar ?? null,
        cagr26Reb: tReb[r.label]?.cagr ?? null,
      }))
      .sort((a, b) => (b.cal11 ?? 0) - (a.cal11 ?? 0));
  }, []);

  const icQuartileData = useMemo(() => {
    const ic = experimentData.combo?.ic;
    if (!ic) return [];
    const qs = ["Q1 (1-12)", "Q2 (13-25)", "Q3 (26-50)", "Q4 (51-100)"];
    return qs.map((q) => ({
      quartile: q,
      "Raw Sharpe": ic.raw_sharpe?.quartilesPct?.[q] ?? 0,
      "Residual Z-Sharpe": ic.residual_z?.quartilesPct?.[q] ?? 0,
    }));
  }, []);

  const fullTop750Map = useMemo(
    () => Object.fromEntries((fullHistoryData.results_topn || []).map((r) => [r.label, r])),
    []
  );
  const fullStaticMap = useMemo(
    () => Object.fromEntries((fullHistoryData.results_1x || []).map((r) => [r.label, r])),
    []
  );

  // ── 6. Sortable Matrix Rows (Clean 32) ──
  const tableRows = useMemo(() => {
    let baseRows = [];
    if (tableDataset === "dual32") {
      baseRows = churnData.results.map((r) => {
        const r26 = fullTop750Map[to26yLabel(r.label)];
        const r26Static = fullStaticMap[to26yLabel(r.label)];
        return {
          ...r,
          cagr26: r26?.cagr ?? null,
          dd26: r26?.maxDrawdown ?? null,
          cagr26Static: r26Static?.cagr ?? null,
          gfc26: r26?.p_03_08?.cagr ?? null,
          isCagr: r.is_16_20?.cagr ?? null,
          oosCagr: r.oos_21_26?.cagr ?? null,
        };
      });
    } else if (tableDataset === "modern32") {
      baseRows = churnData.results.map((r) => ({
        ...r,
        isCagr: r.is_16_20?.cagr ?? null,
        oosCagr: r.oos_21_26?.cagr ?? null,
      }));
    } else {
      const src =
        tableDataset === "full_top750"
          ? fullHistoryData.results_topn
          : tableDataset === "full_2x"
          ? fullHistoryData.results_2x
          : fullHistoryData.results_1x;
      baseRows = src.map((r) => ({
        ...r,
        isCagr: r.p_03_08?.cagr ?? null,
        oosCagr: r.p_21_26?.cagr ?? null,
      }));
    }

    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? baseRows.filter(
          (r) =>
            r.label.toLowerCase().includes(q) ||
            friendlyName(r.label).toLowerCase().includes(q)
        )
      : baseRows;

    const factor = sortConfig.dir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const va = a[sortConfig.key];
      const vb = b[sortConfig.key];
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === "number" && typeof vb === "number") {
        return factor * (va - vb);
      }
      return factor * textCollator.compare(String(va), String(vb));
    });
  }, [tableDataset, searchQuery, sortConfig, fullTop750Map, fullStaticMap]);

  const toggleSort = (key) => {
    setSortConfig((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "label" ? "asc" : "desc" }
    );
  };

  const isDualTable = tableDataset === "dual32";
  const is26yTable =
    tableDataset === "full_top750" || tableDataset === "full_static" || tableDataset === "full_2x";

  const columns = isDualTable
    ? [
        { key: "label", label: "Strategy (≥25 Stocks)", type: "text" },
        { key: "cagr", label: "11y Return", type: "number" },
        { key: "maxDrawdown", label: "11y Drop", type: "number" },
        { key: "calmar", label: "11y Calmar", type: "number" },
        { key: "cagr26", label: "26y Top750", type: "number" },
        { key: "dd26", label: "26y Drop", type: "number" },
        { key: "gfc26", label: "03–08 GFC", type: "number" },
        { key: "cagr26Static", label: "26y ₹1500Cr", type: "number" },
        { key: "annualTurnoverPct", label: "Yearly Churn", type: "number" },
        { key: "tradesPerYear", label: "Trades/Yr", type: "number" },
        { key: "stcgSharePct", label: "STCG%", type: "number" },
      ]
    : [
        { key: "label", label: "Strategy Rule Set", type: "text" },
        { key: "cagr", label: "Yearly Return", type: "number" },
        { key: "maxDrawdown", label: "Worst Drop", type: "number" },
        { key: "calmar", label: "Return / Crash", type: "number" },
        { key: "sharpe", label: "Sharpe", type: "number" },
        { key: "tradesPerYear", label: "Trades / Yr", type: "number" },
        { key: "avgHoldDays", label: "Avg Hold", type: "number" },
        { key: "annualTurnoverPct", label: "Yearly Churn", type: "number" },
        { key: "stcgSharePct", label: "STCG Tax%", type: "number" },
        { key: "isCagr", label: is26yTable ? "2003–08 GFC" : "2016–20", type: "number" },
        { key: "oosCagr", label: "2021–26", type: "number" },
      ];

  const activeDimData =
    dimTab === "cadence"
      ? cadenceData
      : dimTab === "regime"
      ? regimeData
      : dimTab === "ranking"
      ? rankingData
      : churnSizingData;

  return (
    <div className="space-y-6 pb-12">
      {/* Top Bar: Clear Scope + Guided Summary vs Technical Audit Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card/60 border border-border-subtle rounded-xl px-4 py-3">
        <div className="text-xs text-text-muted">
          <span className="font-semibold text-text-primary">₹1 Cr+ Curated Set ({churnData.results.length} Strategies):</span> All hold ≥25 stocks across Raw Sharpe, Z3 Sharpe, Hybrid &amp; Residual Sharpe, include Indian taxes &amp; slippage, and are verified on 11y + 26y history.
        </div>
        <div role="tablist" aria-label="Research view depth" className="flex items-center gap-1 bg-app-bg border border-border-subtle rounded-lg p-1 text-xs">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "simple"}
            onClick={() => setViewMode("simple")}
            className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer transition-colors ${
              viewMode === "simple" ? "bg-emerald-500/20 text-emerald-300" : "text-text-muted hover:text-text-primary"
            }`}
          >
            Guided Summary (Simple)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "audit"}
            onClick={() => setViewMode("audit")}
            className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer transition-colors ${
              viewMode === "audit" ? "bg-sky-500/20 text-sky-300" : "text-text-muted hover:text-text-primary"
            }`}
          >
            Technical Audit &amp; Stress Tests
          </button>
        </div>
      </div>

      {viewMode === "simple" ? (
        <>
          {/* Plain-English Bottom Line & How to Read Guide */}
          <section className="bg-card border border-border-subtle rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-text-primary">
                Bottom Line: 3 Changes That Boost Returns &amp; Cut Trading (≥25 Stocks)
              </h2>
              <p className="text-xs text-text-muted mt-0.5">
                Hover or click any <span className="text-text-primary font-semibold">(i)</span> icon or chart point for exact rule parameters &amp; plain-English takeaways.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="bg-app-bg/70 border border-emerald-500/25 rounded-lg p-3.5">
                <div className="font-semibold text-emerald-300 mb-1">1. New #1 Clean Winner: Hybrid 30/70 BW + Caps</div>
                <p className="text-text-muted leading-relaxed">
                  After strict <span className="text-text-primary font-medium">BE60 + C2C + ±5%</span> hygiene, <span className="text-text-primary font-medium">Hybrid (30Z+70RZ) Biweekly</span> leads both <span className="text-emerald-300 font-mono">11y (30.2% · 0.85 Cal)</span> and <span className="text-emerald-300 font-mono">26y (23.5% · -54.5% DD)</span>, edging pure ResidZ BW (<span className="text-text-primary font-mono">29.9% / 23.4%</span>).
                </p>
              </div>
              <div className="bg-app-bg/70 border border-sky-500/25 rounded-lg p-3.5">
                <div className="font-semibold text-sky-300 mb-1">2. Block New BE/5% Buys — Keep Existing Winners</div>
                <p className="text-text-muted leading-relaxed">
                  <span className="text-text-primary font-medium">Keep Held</span> beats forced BE/5% exits on <span className="text-emerald-300 font-mono">9/11 (11y)</span> &amp; <span className="text-emerald-300 font-mono">6/8 (26y)</span> strategies by <span className="text-emerald-300 font-mono">+1.1–2.2 pp/yr</span>. Dropping the 25% trailing stop + keeping ≥₹1,500Cr / 6m ≥₹1Cr adds another <span className="text-emerald-300 font-mono">+3.9 pp/yr</span> vs Live.
                </p>
              </div>
              <div className="bg-app-bg/70 border border-pink-500/25 rounded-lg p-3.5">
                <div className="font-semibold text-pink-300 mb-1">3. Low-Churn Monthly or NIFTY 150DMA Shield</div>
                <p className="text-text-muted leading-relaxed">
                  <span className="text-text-primary font-medium">Monthly 12w/8w Hold</span> hits <span className="text-emerald-300 font-mono">30.4% / 30.1%</span> at just <span className="text-sky-300 font-mono">238–259%</span> churn. For 2008 crash safety, <span className="text-text-primary font-medium">NIFTY 150DMA</span> leads 26y Calmar (<span className="text-sky-300 font-mono">23.2% · -33.5% DD · 0.69 Cal</span>).
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-2 border-t border-border-subtle/70 text-[11px]">
              <div>
                <span className="font-semibold text-emerald-400">Yearly Return (CAGR):</span>{" "}
                <span className="text-text-muted">Compounded return/yr after tax &amp; slippage.</span>
              </div>
              <div>
                <span className="font-semibold text-rose-400">Worst Drop (MaxDD):</span>{" "}
                <span className="text-text-muted">Biggest peak-to-bottom crash loss sat through.</span>
              </div>
              <div>
                <span className="font-semibold text-amber-300">Yearly Churn (Turnover):</span>{" "}
                <span className="text-text-muted">% of portfolio swapped each yr (lower = less tax).</span>
              </div>
              <div>
                <span className="font-semibold text-sky-300">Return / Crash (Calmar):</span>{" "}
                <span className="text-text-muted">Return divided by Worst Drop (higher is smoother).</span>
              </div>
            </div>
          </section>

          {/* 4 Simple Top Pick Cards (Clean Strict-Hygiene Numbers) */}
          <section aria-label="Recommended ≥25-Stock Strategies vs Current Live" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <VerdictCard
              badge="#1 Clean Overall Winner"
              badgeClass="text-emerald-300 border-emerald-500/30 bg-emerald-500/10"
              headline="Biweekly · Hybrid 30Z+70RZ + Caps"
              plainTitle="Hybrid(30Z+70RZ) | BW | R>50 | Caps"
              metric="30.2%"
              metricSub="clean 11y · 23.5% 26y"
              strategy={byLabel["Hybrid(30Z+70RZ) | BW | R>50 | Caps"]}
              bullets={[
                ["Worst Drop (11y / 26y)", "-35.5% / -54.5% (#1)", "text-emerald-400"],
                ["Calmar (11y / 26y)", "0.85 / 0.43 (#1)", "text-emerald-300"],
                ["Yearly Churn (Keep Held)", "294% (289% 26y)", "text-sky-300"],
                ["vs Exit Next Reb (26y)", "23.5% vs 22.4%", "text-emerald-300"],
              ]}
            />
            <VerdictCard
              badge="Low-Churn Monthly Leaders"
              badgeClass="text-sky-300 border-sky-500/30 bg-sky-500/10"
              headline="Monthly · 12w / 8w Min Hold + Caps"
              plainTitle="ResidZ | M | MinHold12w / 8w | Caps"
              metric="30.4%"
              metricSub="12w · 30.1% 8w (clean)"
              strategy={byLabel["ResidZ | M | MinHold12w | Caps"]}
              bullets={[
                ["Churn (12w / 8w)", "238% / 259% (lowest)", "text-sky-300"],
                ["11y Worst Drop", "-40.9% / -38.9%", "text-amber-300"],
                ["26y Top-750 (12w / 8w)", "22.7% / 22.8%", "text-emerald-300"],
                ["vs ResidZ BW Caps", "29.9% · -36.5% DD", "text-text-primary"],
              ]}
            />
            <VerdictCard
              badge="26-Yr Crash-Protected Winner"
              badgeClass="text-pink-300 border-pink-500/30 bg-pink-500/10"
              headline="Biweekly + NIFTY 150DMA Switch"
              plainTitle="ResidZ | BW | Caps + NIFTY 150DMA"
              metric="23.2%"
              metricSub="clean 26y CAGR (Top-750)"
              strategy={byLabel["ResidZ | BW | Caps + NIFTY 150DMA"]}
              bullets={[
                ["26-Yr Worst Drop", "-33.5% (vs -54.5% unhedged)", "text-emerald-400"],
                ["Clean 11y CAGR / DD", "20.7% / -30.5%", "text-sky-300"],
                ["26-Yr Calmar Score", "0.69 (#1 overall)", "text-emerald-300"],
                ["vs Exit Next Reb (26y)", "23.2% vs 22.8%", "text-text-primary"],
              ]}
            />
            <VerdictCard
              badge="Your Current Live Setup"
              badgeClass="text-rose-300 border-rose-500/30 bg-rose-500/10"
              headline="Weekly · Exit >70 · 200D · 25% Stop"
              plainTitle="Current Live (Strict Hygiene)"
              metric="26.3%"
              metricSub="clean 11y (25.7% pre-hyg)"
              strategy={byLabel["Current Live (W | R>70 | 200D | 25%DD)"]}
              bullets={[
                ["Worst Drop (11y / 26y)", "-38.5% / -60.9%", "text-rose-400"],
                ["Yearly Churn (Keep Held)", "351% (347% 26y)", "text-amber-300"],
                ["26-Yr Top-750 (Clean)", "20.6% (Cal 0.34)", "text-rose-300"],
                ["vs Exit Next Reb (26y)", "20.6% vs 18.6%", "text-amber-300"],
              ]}
            />
          </section>

          {/* Chart 1: 32-Strategy Return vs Trading Map */}
          <section className="bg-card border border-border-subtle rounded-xl p-5">
            <div className="flex flex-wrap items-start justify-between gap-4 mb-3">
              <div>
                <h2 className="text-base font-semibold text-text-primary">
                  Step 1: Return vs. Trading Map ({churnData.results.length} Strategies) — Top-Left Is Best
                </h2>
                <p className="text-xs text-text-muted mt-0.5">
                  Farther <span className="text-text-primary font-medium">UP</span> = higher yearly return after tax. Farther{" "}
                  <span className="text-text-primary font-medium">LEFT</span> = fewer trades &amp; taxes. Dashed line traces the {churnData.pareto.length} optimal trade-offs.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="flex items-center gap-1 bg-app-bg border border-border-subtle rounded-lg p-1">
                  {[
                    ["all", `All ${churnData.results.length} Strategies`],
                    ["pareto", `Optimal Frontier (${churnData.pareto.length})`],
                  ].map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setScatterScope(id)}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                        scatterScope === id ? "bg-emerald-500/20 text-emerald-300" : "text-text-muted hover:text-text-primary"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1 bg-app-bg border border-border-subtle rounded-lg p-1">
                  {["all", "Weekly", "Biweekly", "Monthly"].map((cd) => (
                    <button
                      key={cd}
                      type="button"
                      onClick={() => setCadenceFilter(cd)}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                        cadenceFilter === cd ? "bg-sky-500/20 text-sky-300" : "text-text-muted hover:text-text-primary"
                      }`}
                    >
                      {cd === "all" ? "All Cadences" : cd}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="h-[400px]">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 10, right: 24, bottom: 26, left: 6 }}>
                  <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                  <XAxis
                    type="number"
                    dataKey="annualTurnoverPct"
                    name="Churn"
                    domain={[190, 510]}
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    tickFormatter={(v) => `${v}%`}
                    label={{ value: "Yearly Portfolio Churn % (Left = Less Trading & Tax)", position: "insideBottom", offset: -14, fill: "#94a3b8", fontSize: 11 }}
                  />
                  <YAxis
                    type="number"
                    dataKey="cagr"
                    name="Return"
                    domain={[20, 36]}
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    tickFormatter={(v) => `${v}%`}
                    label={{ value: "Yearly Return % (Post-Tax)", angle: -90, position: "insideLeft", fill: "#94a3b8", fontSize: 11 }}
                  />
                  <ZAxis type="number" dataKey="bubbleSize" range={[80, 250]} />
                  <Tooltip content={<RichScatterTooltip />} cursor={{ strokeDasharray: "3 3", stroke: "#475569" }} />
                  <Legend verticalAlign="top" height={36} wrapperStyle={{ fontSize: 11, paddingBottom: 6 }} />
                  <Scatter
                    name="Best Trade-Off Line (Pareto)"
                    data={paretoLine}
                    fill="#e2e8f0"
                    line={{ stroke: "#e2e8f0", strokeWidth: 2, strokeDasharray: "5 5" }}
                    lineType="joint"
                    shape="diamond"
                    legendType="diamond"
                  />
                  {scatterGroups.baseline.length > 0 && <Scatter name="Live / Baseline" data={scatterGroups.baseline} fill={CATEGORY_META.baseline.color} />}
                  {scatterGroups.cadence_matrix.length > 0 && <Scatter name="Core Cadence" data={scatterGroups.cadence_matrix} fill={CATEGORY_META.cadence_matrix.color} />}
                  {scatterGroups.portfolio_sizing.length > 0 && <Scatter name="Caps, InvVol & N=30" data={scatterGroups.portfolio_sizing} fill={CATEGORY_META.portfolio_sizing.color} />}
                  {scatterGroups.regime_protection.length > 0 && <Scatter name="Crash Filters" data={scatterGroups.regime_protection} fill={CATEGORY_META.regime_protection.color} />}
                  {scatterGroups.exit_tax_churn.length > 0 && <Scatter name="Min Hold & Low Churn" data={scatterGroups.exit_tax_churn} fill={CATEGORY_META.exit_tax_churn.color} />}
                  {scatterGroups.hybrid_combos.length > 0 && <Scatter name="Hybrid Blends" data={scatterGroups.hybrid_combos} fill={CATEGORY_META.hybrid_combos.color} />}
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Chart 2: Step 2 Question-Driven Lever Explorer */}
          <section className="bg-card border border-border-subtle rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="text-base font-semibold text-text-primary">
                  Step 2: What Happens When You Change One Rule at a Time?
                </h2>
                <p className="text-xs text-text-muted mt-0.5">
                  Green bars = yearly return, red bars = worst crash drop (left axis). Yellow/blue line = actual churn % or Calmar score (right axis).
                </p>
              </div>
              <div role="tablist" aria-label="Rule lever questions" className="flex flex-wrap items-center gap-1 bg-app-bg border border-border-subtle rounded-lg p-1 text-xs">
                {[
                  ["cadence", "Weekly vs BW vs Monthly"],
                  ["regime", "Add crash filter?"],
                  ["ranking", "Raw vs Z3 vs Hybrid vs ResidZ"],
                  ["churn_sizing", "Min Hold & Caps"],
                ].map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={dimTab === id}
                    onClick={() => setDimTab(id)}
                    className={`px-3 py-1.5 rounded-md font-medium cursor-pointer transition-colors ${
                      dimTab === id ? "bg-emerald-500/20 text-emerald-300" : "text-text-muted hover:text-text-primary"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div role="tabpanel" className="h-[370px]">
              <ResponsiveContainer width="100%" height="100%">
                {dimTab === "regime" ? (
                  <ComposedChart key="dim-regime" data={activeDimData} margin={{ top: 8, right: 16, left: 16, bottom: 22 }}>
                    <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                    <XAxis dataKey="name" height={86} tick={{ fill: "#94a3b8", fontSize: 10 }} interval={0} angle={-18} textAnchor="end" />
                    <YAxis yAxisId="left" domain={[0, 50]} tick={{ fill: "#94a3b8", fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                    <YAxis yAxisId="right" orientation="right" domain={[0.4, 1.1]} tick={{ fill: "#38bdf8", fontSize: 11 }} tickFormatter={(v) => v.toFixed(2)} />
                    <Tooltip content={<RichBarTooltip />} />
                    <Legend verticalAlign="top" height={32} wrapperStyle={{ fontSize: 11, paddingBottom: 6 }} />
                    <Bar yAxisId="left" dataKey="Yearly Return %" fill="#10b981" radius={[3, 3, 0, 0]} />
                    <Bar yAxisId="left" dataKey="Worst Drop %" fill="#ef4444" radius={[3, 3, 0, 0]} />
                    <Line yAxisId="right" type="monotone" dataKey="Calmar Score" stroke="#38bdf8" strokeWidth={2.5} dot={{ r: 4 }} />
                  </ComposedChart>
                ) : (
                  <ComposedChart key={`dim-${dimTab}`} data={activeDimData} margin={{ top: 8, right: 16, left: 16, bottom: 22 }}>
                    <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                    <XAxis dataKey="name" height={86} tick={{ fill: "#94a3b8", fontSize: 10 }} interval={0} angle={-18} textAnchor="end" />
                    <YAxis yAxisId="left" domain={[0, 50]} tick={{ fill: "#94a3b8", fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                    <YAxis yAxisId="right" orientation="right" domain={[150, 450]} tick={{ fill: "#f59e0b", fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                    <Tooltip content={<RichBarTooltip />} />
                    <Legend verticalAlign="top" height={32} wrapperStyle={{ fontSize: 11, paddingBottom: 6 }} />
                    <Bar yAxisId="left" dataKey="Yearly Return %" fill="#10b981" radius={[3, 3, 0, 0]} />
                    <Bar yAxisId="left" dataKey="Worst Drop %" fill="#ef4444" radius={[3, 3, 0, 0]} />
                    <Line yAxisId="right" type="monotone" dataKey="Yearly Churn %" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 4 }} />
                  </ComposedChart>
                )}
              </ResponsiveContainer>
            </div>
          </section>

          {/* Chart 3: 26-Year Survival Check (All 32 Match!) */}
          <section className="bg-card border border-border-subtle rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="text-base font-semibold text-text-primary">
                  Step 3: Does It Survive 26 Years (Including the 2008 Crash)?
                </h2>
                <p className="text-xs text-text-muted mt-0.5">
                  Every one of the {fullSource.length} strategies tested from 2001 to 2026. Sorted best-to-worst by Return/Crash ratio.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="flex items-center gap-1 bg-app-bg border border-border-subtle rounded-lg p-1">
                  {[
                    ["key9", `Key Picks (${fullKeyCount})`],
                    ["all32", `All ${fullSource.length} Tested`],
                    ["subperiods", "By Market Era"],
                  ].map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setEraView(id)}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                        eraView === id ? "bg-sky-500/20 text-sky-300" : "text-text-muted hover:text-text-primary"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1 bg-app-bg border border-border-subtle rounded-lg p-1">
                  {[
                    ["top750", "Top-750 Universe"],
                    ["static1500", "Static ₹1,500Cr"],
                    ["stress2x", "2× Harsh Slippage"],
                  ].map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setEraUniverse(id)}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                        eraUniverse === id ? "bg-emerald-500/20 text-emerald-300" : "text-text-muted hover:text-text-primary"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="h-[360px]">
              <ResponsiveContainer width="100%" height="100%">
                {eraView === "subperiods" ? (
                  <BarChart data={eraChartData} margin={{ top: 8, right: 20, left: 0, bottom: 8 }}>
                    <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                    <XAxis dataKey="era" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                    <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                    <Tooltip content={<RichBarTooltip />} />
                    <Legend verticalAlign="top" height={34} wrapperStyle={{ fontSize: 11, paddingBottom: 6 }} />
                    <Bar dataKey="Current Live" fill="#ef4444" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="Weekly 25 Stocks" fill="#06b6d4" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="Biweekly 25 Stocks" fill="#10b981" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="NIFTY 150DMA (BW)" fill="#38bdf8" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="NIFTY 200DMA (BW)" fill="#f472b6" radius={[3, 3, 0, 0]} />
                  </BarChart>
                ) : (
                  <ComposedChart data={fullSummaryBars} margin={{ top: 8, right: 20, left: 44, bottom: 24 }}>
                    <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                    <XAxis dataKey="name" height={88} tick={{ fill: "#94a3b8", fontSize: 10 }} interval={0} angle={-22} textAnchor="end" />
                    <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                    <Tooltip content={<RichBarTooltip />} />
                    <Legend verticalAlign="top" height={32} wrapperStyle={{ fontSize: 11, paddingBottom: 6 }} />
                    <Bar dataKey="26y Return %" fill="#10b981" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="26y Worst Drop %" fill="#ef4444" radius={[3, 3, 0, 0]} />
                    <Line type="monotone" dataKey="2003–08 (incl. GFC)" stroke="#38bdf8" strokeWidth={2} dot={{ r: 3 }} />
                  </ComposedChart>
                )}
              </ResponsiveContainer>
            </div>
          </section>
        </>
      ) : (
        /* ── Technical Audit & Stress Tests View ── */
        <div className="space-y-6">
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-card border border-border-subtle rounded-xl p-5">
              <h2 className="text-base font-semibold text-text-primary">
                Stage 0 Audit: Survivorship Bias, Tax Drag &amp; Live Drift
              </h2>
              <p className="text-xs text-text-muted mt-0.5 mb-4">
                Removing survivorship bias (-2.4 pp matched), adding Indian taxes + slippage (-3.1 pp), and current live exit rules (-4.4 pp).
              </p>
              <div className="h-[330px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={auditBars} margin={{ top: 6, right: 16, left: 16, bottom: 16 }}>
                    <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                    <XAxis dataKey="name" height={72} tick={{ fill: "#94a3b8", fontSize: 10 }} interval={0} angle={-18} textAnchor="end" />
                    <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                    <Tooltip content={<RichBarTooltip />} />
                    <Legend verticalAlign="top" height={30} wrapperStyle={{ fontSize: 11, paddingBottom: 6 }} />
                    <Bar dataKey="Yearly Return %" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Worst Drop %" fill="#ef4444" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-card border border-border-subtle rounded-xl p-5">
              <h2 className="text-base font-semibold text-text-primary">
                Live Exit Rule Isolation: Why the 25% Trailing Stop Hurt
              </h2>
              <p className="text-xs text-text-muted mt-0.5 mb-4">
                Widening the stop (25% → 35%) adds +3.5 pp immediately; replacing the stop with OR-Rescue adds +4.4 pp and cuts churn.
              </p>
              <div className="h-[330px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={isolationBars} margin={{ top: 6, right: 16, left: 12, bottom: 16 }}>
                    <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                    <XAxis dataKey="name" height={74} tick={{ fill: "#94a3b8", fontSize: 10 }} interval={0} angle={-20} textAnchor="end" />
                    <YAxis yAxisId="left" tick={{ fill: "#94a3b8", fontSize: 11 }} domain={[15, 38]} tickFormatter={(v) => `${v}%`} />
                    <YAxis yAxisId="right" orientation="right" domain={[200, 450]} tick={{ fill: "#f59e0b", fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                    <Tooltip content={<RichBarTooltip />} />
                    <Legend verticalAlign="top" height={30} wrapperStyle={{ fontSize: 11, paddingBottom: 6 }} />
                    <Bar yAxisId="left" dataKey="Yearly Return %" fill="#3b82f6" radius={[4, 4, 0, 0]}>
                      {isolationBars.map((entry, idx) => (
                        <Cell
                          key={idx}
                          fill={entry.name.includes("25%DD") || entry.name.startsWith("Live") ? "#ef4444" : "#3b82f6"}
                        />
                      ))}
                    </Bar>
                    <Line yAxisId="right" type="monotone" dataKey="Yearly Churn %" stroke="#f59e0b" strokeWidth={2} dot={{ r: 4 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-card border border-border-subtle rounded-xl p-5">
              <h2 className="text-base font-semibold text-text-primary">
                Slippage Stress Test Across {slippageStressData.length} Configs: 1× Realistic vs. 2× Harsh
              </h2>
              <p className="text-xs text-text-muted mt-0.5 mb-4">
                Doubling base+impact slippage (10 bps + 40 bps/√Cr) trims only -0.60 to -1.20 pp across top archetypes.
              </p>
              <div className="h-[340px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={slippageStressData} margin={{ top: 6, right: 16, left: 12, bottom: 18 }}>
                    <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                    <XAxis dataKey="name" height={78} tick={{ fill: "#94a3b8", fontSize: 10 }} interval={0} angle={-24} textAnchor="end" />
                    <YAxis domain={[18, 36]} tick={{ fill: "#94a3b8", fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                    <Tooltip content={<RichBarTooltip />} />
                    <Legend verticalAlign="top" height={30} wrapperStyle={{ fontSize: 11, paddingBottom: 6 }} />
                    <Bar dataKey="1× Realistic Slippage" fill="#10b981" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="2× Harsh Slippage" fill="#0ea5e9" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-card border border-border-subtle rounded-xl p-5">
              <h2 className="text-base font-semibold text-text-primary">
                Rank IC &amp; 4-Week Forward Return Monotonicity
              </h2>
              <p className="text-xs text-text-muted mt-0.5 mb-4">
                Residual Z-Sharpe lifts full-universe IC (0.0273 → 0.0308) and turns Top-25 IC positive (-0.0140 → +0.0114).
              </p>
              <div className="h-[340px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={icQuartileData} margin={{ top: 6, right: 16, left: 0, bottom: 14 }}>
                    <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                    <XAxis dataKey="quartile" height={40} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                    <YAxis domain={[1.2, 3.0]} tick={{ fill: "#94a3b8", fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                    <Tooltip content={<RichBarTooltip />} />
                    <Legend verticalAlign="top" height={30} wrapperStyle={{ fontSize: 11, paddingBottom: 6 }} />
                    <Bar dataKey="Raw Sharpe" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Residual Z-Sharpe" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          <section className="bg-card border border-border-subtle rounded-xl p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-semibold text-text-primary">
                  Universe &amp; Liquidity Check: {universeVolumeData.kept?.length || 0} Kept of {universeVolumeData.testedCount || 0} Tested (on #1 ResidZ BW Caps)
                </h2>
                <p className="text-xs text-text-muted mt-0.5">
                  Tested Top-750, Top-1000, Mcap ≥ ₹1,500Cr &amp; ≥ ₹2,000Cr × 6m/1y median turnover (≥ ₹1 / ₹1.5 / ₹2Cr).{" "}
                  <span className="text-slate-300 font-medium">
                    Discarded {universeVolumeData.discardedCount || 0} obvious rejections
                  </span>{" "}
                  (all 6 Top-1000 matched Top-750 identically; 10 high-threshold/1y filters dropped CAGR to 25.7%–28.5%).
                </p>
              </div>
              <span className="text-[10px] font-mono uppercase px-2 py-1 rounded border border-emerald-500/35 bg-emerald-500/10 text-emerald-300">
                Winner: ≥₹1,500Cr · 6m ≥₹1Cr (33.3% / 0.94 Cal)
              </span>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
              <div className="lg:col-span-7 h-[290px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={universeVolumeBars} margin={{ top: 6, right: 16, left: 10, bottom: 20 }}>
                    <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                    <XAxis dataKey="name" height={72} tick={{ fill: "#94a3b8", fontSize: 10 }} interval={0} angle={-18} textAnchor="end" />
                    <YAxis yAxisId="left" domain={[0, 44]} tick={{ fill: "#94a3b8", fontSize: 10 }} tickFormatter={(v) => `${v}%`} />
                    <YAxis yAxisId="right" orientation="right" domain={[0.6, 1.05]} tick={{ fill: "#38bdf8", fontSize: 10 }} tickFormatter={(v) => v.toFixed(2)} />
                    <Tooltip content={<RichBarTooltip />} />
                    <Legend verticalAlign="top" height={28} wrapperStyle={{ fontSize: 11 }} />
                    <Bar yAxisId="left" dataKey="Yearly Return %" fill="#10b981" radius={[3, 3, 0, 0]} />
                    <Bar yAxisId="left" dataKey="Worst Drop %" fill="#ef444499" radius={[3, 3, 0, 0]} />
                    <Line yAxisId="right" type="monotone" dataKey="Calmar Score" stroke="#38bdf8" strokeWidth={2.2} dot={{ r: 3.5 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <div className="lg:col-span-5 overflow-x-auto rounded-lg border border-border-subtle">
                <table className="w-full text-[11px] text-left border-collapse">
                  <thead>
                    <tr className="bg-[#0b111c] text-text-muted text-[9.5px] uppercase tracking-wider border-b border-border-subtle">
                      <th className="px-2.5 py-2 font-semibold">Kept Filter</th>
                      <th className="px-2 py-2 text-right font-semibold">CAGR</th>
                      <th className="px-2 py-2 text-right font-semibold">DD</th>
                      <th className="px-2 py-2 text-right font-semibold">Cal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle/50 font-mono">
                    {(universeVolumeData.kept || []).map((r, idx) => (
                      <tr key={r.id} className={idx === 0 ? "bg-emerald-500/10" : ""}>
                        <td className="px-2.5 py-1.5 font-sans">
                          <div className={idx === 0 ? "font-semibold text-emerald-300" : "text-text-primary"}>{r.label}</div>
                          <div className="text-[9.5px] text-text-muted">{r.keepReason}</div>
                        </td>
                        <td className="px-2 py-1.5 text-right font-semibold text-emerald-400">{r.cagr.toFixed(1)}%</td>
                        <td className="px-2 py-1.5 text-right text-rose-400">{r.maxDrawdown.toFixed(1)}%</td>
                        <td className="px-2 py-1.5 text-right text-sky-300">{r.calmar.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section className="bg-card border border-border-subtle rounded-xl p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-semibold text-text-primary">
                  Strict Hygiene Audit: BE60 + C2C + ±5% Band &amp; BE Exit Timing
                </h2>
                <p className="text-xs text-text-muted mt-0.5">
                  Excludes BE/BZ cooldown (60d), C2C locks (≤1/60d, ≤4/252d), and ±5% band proxy from new buys.{" "}
                  <span className="text-emerald-300 font-medium">Keep Held</span> beats forced exits on 9/11 (11y) &amp; 6/8 (26y) strategies.
                </p>
              </div>
              <span className="text-[10px] font-mono uppercase px-2 py-1 rounded border border-emerald-500/35 bg-emerald-500/10 text-emerald-300">
                New #1 Clean: Hybrid 30/70 BW (30.2% 11y · 23.5% 26y)
              </span>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
              <div className="lg:col-span-6 h-[290px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hygieneCompareBars} margin={{ top: 6, right: 12, left: 6, bottom: 20 }}>
                    <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                    <XAxis dataKey="name" height={68} tick={{ fill: "#94a3b8", fontSize: 10 }} interval={0} angle={-18} textAnchor="end" />
                    <YAxis domain={[18, 34]} tick={{ fill: "#94a3b8", fontSize: 10 }} tickFormatter={(v) => `${v}%`} />
                    <Tooltip content={<RichBarTooltip />} />
                    <Legend verticalAlign="top" height={28} wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="Keep Held (New Only)" fill="#10b981" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="Exit Next Rebalance" fill="#38bdf8" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="Exit Immediate" fill="#f59e0b" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="lg:col-span-6 overflow-x-auto rounded-lg border border-border-subtle">
                <table className="w-full text-[11px] text-left border-collapse">
                  <thead>
                    <tr className="bg-[#0b111c] text-text-muted text-[9.5px] uppercase tracking-wider border-b border-border-subtle">
                      <th className="px-2.5 py-2 font-semibold">Strategy (Keep Held)</th>
                      <th className="px-2 py-2 text-right font-semibold">11y</th>
                      <th className="px-2 py-2 text-right font-semibold">Cal</th>
                      <th className="px-2 py-2 text-right font-semibold">Turn</th>
                      <th className="px-2 py-2 text-right font-semibold">26y T750</th>
                      <th className="px-2 py-2 text-right font-semibold">26y DD</th>
                      <th className="px-2 py-2 text-right font-semibold">26y Reb</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle/50 font-mono">
                    {hygieneSummaryRows.map((r, idx) => (
                      <tr key={r.rawLabel} className={idx === 0 ? "bg-emerald-500/10" : ""}>
                        <td className={`px-2.5 py-1.5 font-sans ${idx === 0 ? "font-semibold text-emerald-300" : "text-text-primary"}`}>
                          {r.label}
                        </td>
                        <td className="px-2 py-1.5 text-right font-semibold text-emerald-400">{r.cagr11?.toFixed(1)}%</td>
                        <td className="px-2 py-1.5 text-right text-sky-300">{r.cal11?.toFixed(2)}</td>
                        <td className="px-2 py-1.5 text-right text-amber-300">{r.turn11?.toFixed(0)}%</td>
                        <td className="px-2 py-1.5 text-right font-semibold text-pink-300">{r.cagr26?.toFixed(1)}%</td>
                        <td className="px-2 py-1.5 text-right text-rose-400">{r.dd26?.toFixed(1)}%</td>
                        <td className="px-2 py-1.5 text-right text-slate-300">{r.cagr26Reb?.toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Side-by-Side Comparison Matrix (All 24 Clean Strategies) */}
      <section className="bg-card border border-border-subtle rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h2 id="matrix-table-caption" className="text-base font-semibold text-text-primary">
              Step 4: Compare Strategies Side by Side ({tableRows.length} shown)
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              Click any column header to sort, or click <span className="text-text-primary font-semibold">(i)</span> on any row for full rule specs.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter strategies (e.g. Monthly, 150DMA)..."
              aria-label="Filter configurations"
              className="w-56 sm:w-64 bg-app-bg border border-border-subtle rounded-lg px-3 py-1.5 text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent"
            />
            <div className="flex flex-wrap items-center gap-1 bg-app-bg border border-border-subtle rounded-lg p-1">
              {[
                ["dual32", `11y + 26y (${churnData.results.length})`],
                ["modern32", "11y Detail"],
                ["full_top750", "26y Top-750"],
                ["full_static", "26y ₹1,500Cr"],
                ["full_2x", "26y 2× Slip"],
              ].map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTableDataset(id)}
                  className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                    tableDataset === id ? "bg-emerald-500/20 text-emerald-300" : "text-text-muted hover:text-text-primary"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div tabIndex={0} role="region" aria-labelledby="matrix-table-caption" className="research-table-wrapper rounded-lg border border-border-subtle">
          <table className="research-table text-xs text-left">
            <caption className="sr-only">Momentum strategy backtest metrics comparison</caption>
            <thead>
              <tr className="border-b border-border-subtle text-text-muted">
                {columns.map((col, i) => {
                  const isSorted = sortConfig.key === col.key;
                  return (
                    <th
                      key={col.key}
                      scope="col"
                      aria-sort={isSorted ? (sortConfig.dir === "asc" ? "ascending" : "descending") : undefined}
                      className={`font-semibold text-[11px] uppercase tracking-wider border-b border-border-subtle ${
                        i === 0 ? "text-left" : "text-right"
                      }`}
                    >
                      <button
                        type="button"
                        aria-description="Sortable"
                        onClick={() => toggleSort(col.key)}
                        className={`w-full min-h-[36px] px-3 py-2 flex items-center gap-1.5 cursor-pointer hover:text-text-primary focus-visible:outline-2 focus-visible:outline-accent ${
                          i === 0 ? "justify-start" : "justify-end"
                        } ${isSorted ? "text-emerald-400" : ""}`}
                      >
                        <span>{col.label}</span>
                        <span aria-hidden="true" className="text-[10px] opacity-80">
                          {isSorted ? (sortConfig.dir === "asc" ? "▲" : "▼") : "↕"}
                        </span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle/50 font-mono">
              {tableRows.map((r) => {
                const isPareto = paretoLabelSet.has(r.label);
                const isLive = r.label.startsWith("Current Live");
                const catMeta = CATEGORY_META[getCategory(r)] || { color: "#94a3b8" };
                const nice = friendlyName(r.label);
                const hasAlias = nice !== r.label;
                return (
                  <tr
                    key={`${tableDataset}-${r.label}`}
                    className={`hover:bg-card-elevated/70 transition-colors ${
                      isPareto ? "bg-emerald-500/5" : isLive ? "bg-rose-500/5" : ""
                    }`}
                  >
                    <th scope="row" className="px-3 py-2.5 font-sans font-medium text-text-primary whitespace-nowrap border-r border-border-subtle/40">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-block w-2 h-2 rounded-full shrink-0"
                          style={{ background: catMeta.color }}
                          aria-hidden="true"
                        />
                        <div>
                          <div className="flex items-center gap-1.5">
                            <StrategyInfoTrigger strategy={r} align="right">
                              <span className="cursor-help underline decoration-dotted decoration-slate-500/70 underline-offset-4">
                                {nice}
                              </span>
                            </StrategyInfoTrigger>
                            {isPareto && (tableDataset === "dual32" || tableDataset === "modern32") && (
                              <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                Optimal
                              </span>
                            )}
                          </div>
                          {hasAlias && (
                            <div className="text-[10px] font-mono text-text-muted">{r.label}</div>
                          )}
                        </div>
                      </div>
                    </th>
                    <td className="px-3 py-2.5 text-right font-semibold text-emerald-400">{r.cagr.toFixed(1)}%</td>
                    <td className="px-3 py-2.5 text-right text-rose-400">{r.maxDrawdown.toFixed(1)}%</td>
                    <td className="px-3 py-2.5 text-right">{r.calmar.toFixed(2)}</td>
                    {isDualTable ? (
                      <>
                        <td className="px-3 py-2.5 text-right font-semibold text-pink-300">
                          {r.cagr26 != null ? `${r.cagr26.toFixed(1)}%` : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right text-rose-300">
                          {r.dd26 != null ? `${r.dd26.toFixed(1)}%` : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right text-sky-300">
                          {r.gfc26 != null ? `${r.gfc26.toFixed(1)}%` : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {r.cagr26Static != null ? `${r.cagr26Static.toFixed(1)}%` : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right text-amber-300">{r.annualTurnoverPct.toFixed(0)}%</td>
                        <td className="px-3 py-2.5 text-right">{r.tradesPerYear.toFixed(0)}</td>
                        <td className="px-3 py-2.5 text-right">{r.stcgSharePct.toFixed(0)}%</td>
                      </>
                    ) : (
                      <>
                        <td className="px-3 py-2.5 text-right">{r.sharpe.toFixed(2)}</td>
                        <td className="px-3 py-2.5 text-right">{r.tradesPerYear.toFixed(0)}</td>
                        <td className="px-3 py-2.5 text-right">{r.avgHoldDays.toFixed(0)}d</td>
                        <td className="px-3 py-2.5 text-right text-amber-300">{r.annualTurnoverPct.toFixed(0)}%</td>
                        <td className="px-3 py-2.5 text-right">{r.stcgSharePct.toFixed(0)}%</td>
                        <td className="px-3 py-2.5 text-right">{r.isCagr != null ? `${r.isCagr.toFixed(1)}%` : "—"}</td>
                        <td className="px-3 py-2.5 text-right text-sky-400">{r.oosCagr != null ? `${r.oosCagr.toFixed(1)}%` : "—"}</td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
