'use client';

import { useMemo, useRef, useEffect, memo } from 'react';
import { motion } from 'framer-motion';

// ============================================================================
// Constants
// ============================================================================

export const SIDEBAR_INDICES = [
  'NIFTY 50',
  'NIFTY500 Momentum 50',
  'NIFTY Total Market',
];

// ============================================================================
// Types
// ============================================================================

interface IndexSummary {
  name: string;
  shortName: string;
  category: string;
  value: number;
  change: number;
  changePercent: number;
}

interface IndexSidebarProps {
  indices: IndexSummary[];
  selectedIndex: string;
  onSelectIndex: (name: string) => void;
  isMobile: boolean;
}

// ============================================================================
// Animated Value (smooth number transitions)
// ============================================================================

function AnimatedValue({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const displayRef = useRef<HTMLSpanElement>(null);
  const prevValueRef = useRef(value);
  const animationRef = useRef<number>(0);

  useEffect(() => {
    const from = prevValueRef.current;
    const to = value;
    if (from === to) return;

    const duration = 400;
    const startTime = performance.now();

    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = from + (to - from) * eased;

      if (displayRef.current) {
        displayRef.current.textContent = current.toLocaleString('en-IN', {
          maximumFractionDigits: decimals,
          minimumFractionDigits: decimals,
        });
      }

      if (progress < 1) {
        animationRef.current = requestAnimationFrame(animate);
      } else {
        prevValueRef.current = to;
      }
    };

    animationRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationRef.current);
  }, [value, decimals]);

  return (
    <span ref={displayRef}>
      {value.toLocaleString('en-IN', { maximumFractionDigits: decimals, minimumFractionDigits: decimals })}
    </span>
  );
}

// ============================================================================
// Desktop Sidebar Card
// ============================================================================

function SidebarCard({
  idx,
  isSelected,
  onSelect,
  index,
}: {
  idx: IndexSummary;
  isSelected: boolean;
  onSelect: () => void;
  index: number;
}) {
  const isPositive = idx.changePercent >= 0;

  return (
    <motion.button
      onClick={onSelect}
      initial={{ opacity: 0, x: -12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: index * 0.04, duration: 0.3, ease: 'easeOut' }}
      className={`relative w-full text-left px-3.5 py-3 rounded-xl border transition-all duration-200 cursor-pointer ${
        isSelected
          ? 'bg-gradient-to-br from-primary-strong/20 via-brand-secondary/15 to-brand-highlight/10 border-primary/40 shadow-[0_0_15px_color-mix(in_srgb,_var(--primary)_12%,_transparent)]'
          : 'bg-card-alt/50 border-border-subtle hover:border-border hover:bg-muted/40'
      }`}
    >
      <span
        className={`text-[11px] font-medium tracking-wide block truncate ${
          isSelected ? 'text-primary-light' : 'text-muted-foreground'
        }`}
      >
        {idx.shortName || idx.name}
      </span>

      {idx.value > 0 && (
        <span
          className={`text-[17px] font-extrabold tabular-nums block mt-0.5 ${
            isPositive ? 'text-gain' : 'text-negative-text'
          }`}
        >
          {isPositive ? '+' : ''}
          <AnimatedValue value={idx.changePercent} decimals={2} />%
        </span>
      )}

      <span
        className={`text-[11px] tabular-nums mt-0.5 block ${
          isSelected ? 'text-subtle' : 'text-dim'
        }`}
      >
        {idx.value > 0 ? <AnimatedValue value={idx.value} /> : '—'}
      </span>

      {isSelected && (
        <motion.div
          className="absolute left-0 top-2 bottom-2 w-[3px] bg-gradient-to-b from-primary to-brand-highlight rounded-full"
          layoutId="sidebarIndicator"
          transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        />
      )}
    </motion.button>
  );
}

// ============================================================================
// Mobile Pill
// ============================================================================

function MobilePill({
  idx,
  isSelected,
  onSelect,
  index,
}: {
  idx: IndexSummary;
  isSelected: boolean;
  onSelect: () => void;
  index: number;
}) {
  const isPositive = idx.changePercent >= 0;

  // Clear display name for the 3 indices on mobile
  const getShortLabel = (name: string, shortName: string) => {
    if (name.includes('Momentum 50') || name.includes('M50')) return 'Mom 500/50';
    if (name.includes('Total Market')) return 'Total Market';
    if (name.includes('50')) return 'Nifty 50';
    return shortName || name;
  };
  const shortLabel = getShortLabel(idx.name, idx.shortName);

  return (
    <motion.button
      onClick={onSelect}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.03, duration: 0.2 }}
      className={`w-full min-w-0 flex flex-col items-center justify-center text-center px-2 py-2 rounded-xl border transition-all duration-200 cursor-pointer ${
        isSelected
          ? 'bg-gradient-to-br from-primary-strong/20 via-brand-secondary/15 to-brand-highlight/10 border-primary/40 shadow-[0_0_12px_color-mix(in_srgb,_var(--primary)_15%,_transparent)]'
          : 'bg-card-alt/50 border-border-subtle hover:border-border'
      }`}
    >
      <span className={`text-[10px] sm:text-[11px] font-semibold truncate w-full text-center ${isSelected ? 'text-primary-light' : 'text-muted-foreground'}`}>
        {shortLabel}
      </span>
      {idx.value > 0 && (
        <span className={`text-[13px] sm:text-[14px] font-extrabold tabular-nums block mt-0.5 w-full text-center ${isPositive ? 'text-gain' : 'text-negative-text'}`}>
          {isPositive ? '+' : ''}<AnimatedValue value={idx.changePercent} decimals={2} />%
        </span>
      )}
      <span className={`text-[10px] tabular-nums mt-0.5 block truncate w-full text-center ${isSelected ? 'text-subtle' : 'text-dim'}`}>
        {idx.value > 0 ? <AnimatedValue value={idx.value} /> : '—'}
      </span>
    </motion.button>
  );
}

// ============================================================================
// Main Component
// ============================================================================

export default memo(function IndexSidebar({ indices, selectedIndex, onSelectIndex, isMobile }: IndexSidebarProps) {
  // Filter to sidebar indices + currently selected index if not in default list
  const sidebarIndices = useMemo(() => {
    const list = SIDEBAR_INDICES
      .map(name => indices.find(i => i.name === name))
      .filter((i): i is IndexSummary => !!i);

    if (selectedIndex && !SIDEBAR_INDICES.includes(selectedIndex)) {
      const activeIdx = indices.find(i => i.name === selectedIndex);
      if (activeIdx) {
        list.push(activeIdx);
      } else {
        list.push({
          name: selectedIndex,
          shortName: selectedIndex.replace(/^NIFTY\s+/i, ''),
          category: 'sectoral',
          value: 0,
          change: 0,
          changePercent: 0,
        });
      }
    }
    return list;
  }, [indices, selectedIndex]);

  if (sidebarIndices.length === 0) return null;

  // Mobile: responsive grid (3 cols default, 2x2 or 4 cols when custom index selected)
  if (isMobile) {
    return (
      <div className="w-full">
        <div className={`grid gap-2 ${sidebarIndices.length > 3 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
          {sidebarIndices.map((idx, i) => (
            <MobilePill
              key={idx.name}
              idx={idx}
              isSelected={selectedIndex === idx.name}
              onSelect={() => onSelectIndex(idx.name)}
              index={i}
            />
          ))}
        </div>
      </div>
    );
  }

  // Desktop: vertical sidebar
  return (
    <div className="flex flex-col gap-2 w-[220px] shrink-0 sticky top-4 self-start">
      {sidebarIndices.map((idx, i) => (
        <SidebarCard
          key={idx.name}
          idx={idx}
          isSelected={selectedIndex === idx.name}
          onSelect={() => onSelectIndex(idx.name)}
          index={i}
        />
      ))}
    </div>
  );
});
