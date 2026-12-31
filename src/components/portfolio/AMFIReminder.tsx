import { getCurrentAMFIPeriod, hasAMFIData } from '@/lib/amfi';
import { cookies } from 'next/headers';
import { session, sessionName } from '@/lib/access';
import { Alert } from '@heroui/react';
import Link from 'next/link';
import { History } from 'lucide-react';

export default async function AMFIReminder() {
    const token = process.env.OUTPUT !== 'export' ? (await cookies()).get(sessionName)?.value : undefined;
    const unlocked = token ? Boolean(await session(token).catch(() => null)) : false;
    if (!unlocked) return null;

    const currentPeriod = getCurrentAMFIPeriod();
    const hasCurrentData = await hasAMFIData(currentPeriod);

    if (hasCurrentData) return null;

    const periodLabel = `${currentPeriod.year} ${currentPeriod.halfYear}`;

    return (
        <Alert
            status="warning"
            className="mb-4 rounded-2xl bg-warning/10 text-warning-text border border-warning/20"
        >
            <Alert.Indicator>
                <History className="size-5 text-warning" aria-hidden />
            </Alert.Indicator>
            <Alert.Content>
                <Alert.Title className="font-bold text-warning-text">AMFI Categorization Update Needed</Alert.Title>
                <Alert.Description className="text-warning-text/90">
                    Data for <strong>{periodLabel}</strong> is missing. This might affect the accuracy of your market cap distribution.
                    <div className="mt-2">
                        <Link
                            href="/settings"
                            className="text-xs font-bold uppercase tracking-wider bg-warning/20 px-3 py-1 rounded-full hover:bg-warning/30 transition-colors inline-block"
                        >
                            Upload Now
                        </Link>
                    </div>
                </Alert.Description>
            </Alert.Content>
        </Alert>
    );
}
