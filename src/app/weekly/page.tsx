import WeeklyTable from './WeeklyTable';
import { prisma } from "@/lib/db";
export const dynamic = 'force-dynamic';

export default async function WeeklySnapshotPage() {
    const snapshots = await prisma.weeklyPortfolioSnapshot.findMany({
        orderBy: { date: 'desc' },
        take: 52 
    });

    return <WeeklyTable snapshots={snapshots} />;
}
