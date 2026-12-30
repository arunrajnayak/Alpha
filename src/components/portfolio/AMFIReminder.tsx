import { getCurrentAMFIPeriod, hasAMFIData } from '@/lib/amfi';
import Link from 'next/link';

export default async function AMFIReminder() {
    const currentPeriod = getCurrentAMFIPeriod();
    const hasCurrentData = await hasAMFIData(currentPeriod);

    if (hasCurrentData) return null;

    const periodLabel = `${currentPeriod.year} ${currentPeriod.halfYear}`;

    return (
        <aside className="mb-8 rounded-xl border border-warning/20 bg-warning/10 p-4 text-warning-text">
            <h2 className="font-bold">AMFI Categorization Update Needed</h2>
            Missing <strong>{periodLabel}</strong> data may affect market cap distribution.
            <div className="mt-2">
                <Link 
                    href="/settings" 
                    className="text-xs font-bold uppercase tracking-wider bg-warning/20 px-3 py-1 rounded-full hover:bg-warning/30 transition-colors inline-block"
                >
                    Upload Now
                </Link>
            </div>
        </aside>
    );
}
