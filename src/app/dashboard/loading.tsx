'use client';

import { useLiveData } from '@/context/LiveDataContext';
import { DashboardLayout } from './DashboardLayout';

export default function Loading() {
  const { privacyMode } = useLiveData();
  return (
    <div className="page-stack">
      <span role="status" className="sr-only">Loading page…</span>
      <DashboardLayout privacyMode={privacyMode} />
    </div>
  );
}
