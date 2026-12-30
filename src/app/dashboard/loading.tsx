import { PageSkeleton } from '@/components/ui/PageSkeleton';
import { DashboardLayout } from './DashboardLayout';

export default function Loading() {
  return <PageSkeleton><DashboardLayout /></PageSkeleton>;
}
