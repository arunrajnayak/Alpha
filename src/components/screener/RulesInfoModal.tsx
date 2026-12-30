'use client';

import { timings } from '@/lib/ui-motion';
import { motion, AnimatePresence } from 'motion/react';

interface RulesInfoModalProps {
  open: boolean;
  onClose: () => void;
}

export default function RulesInfoModal({ open, onClose }: RulesInfoModalProps) {
  if (!open) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-overlay/60 backdrop-blur-sm"
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: timings.selection }}
          className="relative w-full max-w-xl max-h-[85vh] overflow-y-auto bg-card-alt border border-border rounded-2xl shadow-2xl"
          onClick={e => e.stopPropagation()}
        >
          <div className="p-6 flex flex-col gap-5">
            {/* Header */}
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-foreground">Strategy Rules</h2>
              <button onClick={onClose} className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-highlight/10 transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            {/* Universe Filters */}
            <Section title="Entry Criteria" subtitle="All must pass to appear in the ranked list (AND logic).">
              <RuleRow label="Exchange" value="NSE equity (EQ series only — BE excluded unless in portfolio) + GOLDBEES, SILVERBEES" />
              <RuleRow label="Market Cap" value=">= 1,500 Crores (NSE bhavcopy)" />
              <RuleRow label="Min Price" value=">= ₹50 (ETFs exempt)" />
              <RuleRow label="Volume" value="Median daily turnover >= ₹1 Cr (126 trading days)" />
              <RuleRow label="Circuit Limit" value="Band width >= 15% (5% and 2% circuit stocks excluded unless in portfolio)" />
              <RuleRow label="New positions" value="At most 25 circuit-hit sessions in 252 (exact persisted UC/LC hits where available; OHLC fallback for older rows). Exclude suspected ±5% bands and current BE/BZ stocks. ETFs exempt." />
              <RuleRow label="200 DMA" value="Close >= 200-day simple moving average" />
              <RuleRow label="ATH Proximity" value="Close >= 70% of all-time high" />
            </Section>

            {/* Exit Signals */}
            <Section title="Portfolio Exit & Warning Signals" subtitle="Evaluated daily for active portfolio holdings.">
              <RuleRow label="🔴 Exit (Red)" value="Rank > 75, rank 51–75 with BOTH a close below the 50 DMA and a drawdown over 20% from the peak since entry, unranked with a drawdown over 25% from the peak since entry, or unranked with close below 200 DMA and more than 25% below ATH" />
              <RuleRow label="🟡 Warning (Yellow)" value="Unless an exit applies, rank 51–75, below 50 DMA, unranked but trend protected, drawdown over 20%, BE or narrow band" />
              <RuleRow label="🔒 Min Hold" value="Holdings < 14 days old are locked against premature exit signals" />
            </Section>

            {/* Scoring */}
            <Section title="Scoring Formula">
              <div className="space-y-2 text-sm text-subtle">
                <p className="font-mono text-xs text-muted-foreground bg-muted/50 rounded-lg p-3">
                  Hybrid = 30% raw momentum Z + 70% residual momentum Z
                </p>
                <div className="space-y-1.5">
                  <p><span className="text-dim">Sharpe</span> = (mean × 252) / (std × √252) — annualized, sample std, rf = 0</p>
                  <p>Subtract beta × daily NIFTY 50 return from each daily stock return for residual momentum. Standardize each Sharpe across eligible stocks, clip to ±3 and average the three horizons per component.</p>
                  <p><span className="text-dim">Beta</span> = Cov(R_stock, R_nifty50) / Var(R_nifty50) — 1-year lookback (252 trading days); clipped to [-0.5, 2.5] when computing residual returns</p>
                  <p><span className="text-dim">3m window</span> = 62 returns ending 21 days ago (4m→1m, skips recent month)</p>
                  <p><span className="text-dim">ATH proximity</span> = entry filter only (≥70% of ATH), not part of score</p>
                </div>
              </div>
            </Section>

            {/* Lookback Windows */}
            <Section title="Sharpe Lookback Windows">
              <RuleRow label="12-month" value="252 trading days ending today" />
              <RuleRow label="6-month" value="126 trading days ending today" />
              <RuleRow label="3-month" value="63 closes ending 21 days ago (skip recent month)" />
              <RuleRow label="Min data" value="248 trading observations" />
              <RuleRow label="Min returns" value="20 daily returns per window (else excluded)" />
            </Section>

            {/* ATH */}
            <Section title="All-Time High">
              <RuleRow label="Scope" value="True all-time high (from 2000, seeded from monthly candles)" />
              <RuleRow label="Update" value="Daily from latest candle highs" />
            </Section>

            {/* Ranking */}
            <Section title="Ranking">
              <RuleRow label="Method" value="Sort by composite score (descending)" />
              <RuleRow label="Universe" value="All qualifying stocks ranked (no cap)" />
              <RuleRow label="History" value="50 trading days retained" />
              <RuleRow label="Schedule" value="Daily rankings at 4:30 PM IST, biweekly strategy review" />
            </Section>

          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="bg-muted/30 border border-border-subtle rounded-xl p-4">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {subtitle && <p className="text-[10px] text-dim mt-0.5">{subtitle}</p>}
      </div>
      <div className="space-y-2">
        {children}
      </div>
    </div>
  );
}

function RuleRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start gap-3 text-xs">
      <span className="text-dim font-medium min-w-[90px] shrink-0">{label}</span>
      <span className="text-subtle">{value}</span>
    </div>
  );
}
