'use client';

import { usePrivacy } from '@/context/LiveDataContext';
import { DashboardLayout } from './DashboardLayout';

export default function Loading() {
  const { privacyMode } = usePrivacy();
  return (
    <div className="page-stack">
      <span role="status" className="sr-only">Loading page…</span>
      <DashboardLayout privacyMode={privacyMode} />
    </div>
  );
}
