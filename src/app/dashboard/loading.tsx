'use client';

import { useLiveData } from '@/context/LiveDataContext';
import { PageSkeleton } from '@/components/ui/PageSkeleton';
import { DashboardLayout } from './DashboardLayout';

export default function Loading() {
  const { privacyMode } = useLiveData();
  return <PageSkeleton><DashboardLayout privacyMode={privacyMode} /></PageSkeleton>;
}
