'use client';

import { useEffect, useEffectEvent, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useLiveData } from '@/context/LiveDataContext';
import { formatCurrency, formatNumber } from '@/lib/format';

const DEFAULT_TITLE = 'A🏃lpha';
const ROTATION_MS = 4_000;
const BACKGROUND_REFRESH_MS = 30_000;

export default function DynamicTitle() {
  const { data, showDynamicTitle, privacyMode, isStreaming, refreshPrices } = useLiveData();
  const isLive = usePathname() === '/';
  const enabled = isLive && showDynamicTitle && !!data;
  const index = useRef(0);

  // Hidden tabs can suspend animation frames. Update the browser title directly,
  // without scheduling a React render for every rotation.
  const writeTitle = useEffectEvent((advance: boolean) => {
    if (!enabled || !data) {
      document.title = DEFAULT_TITLE;
      index.current = 0;
      return;
    }
    const nifty = data.indices.find(item => item.name === 'Nifty 50');
    const count = nifty ? 3 : 2;
    index.current = (index.current + Number(advance)) % count;

    if (index.current === 0) {
      const sign = data.dayGain >= 0 ? '+' : '';
      const percent = `${sign}${data.dayGainPercent.toFixed(2)}%`;
      document.title = privacyMode ? percent : `${sign}${formatCurrency(data.dayGain, 0, 0)} (${percent})`;
    } else if (index.current === 1 && nifty) {
      const sign = nifty.percentChange >= 0 ? '+' : '';
      document.title = `NF50: ${formatNumber(nifty.currentPrice, 0, 0)} (${sign}${nifty.percentChange.toFixed(2)}%)`;
    } else {
      document.title = `${data.advances}↑ | ${data.declines}↓`;
    }
  });

  useEffect(() => {
    if (isLive) writeTitle(false);
  }, [isLive, enabled, data, privacyMode]);

  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => writeTitle(true), ROTATION_MS);
    return () => clearInterval(timer);
  }, [enabled]);

  const refreshIfStale = useEffectEvent(() => {
    if (!document.hidden || !data) return;
    if (data.marketStatus !== 'OPEN' && data.marketStatus !== 'PRE_OPEN') return;
    if (!isStreaming || Date.now() - Date.parse(data.lastUpdated) >= BACKGROUND_REFRESH_MS) {
      void refreshPrices();
    }
  });

  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(refreshIfStale, BACKGROUND_REFRESH_MS);
    return () => clearInterval(timer);
  }, [enabled]);

  return null;
}
