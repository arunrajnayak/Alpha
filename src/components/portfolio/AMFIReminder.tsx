import { getCurrentAMFIPeriod, hasAMFIData } from '@/lib/amfi';
import { cookies } from 'next/headers';
import { session, sessionName } from '@/lib/access';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Link from 'next/link';
import UpdateIcon from '@mui/icons-material/Update';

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
            severity="warning" 
            icon={<UpdateIcon />}
            sx={{ 
                mb: 4, 
                borderRadius: '1rem',
                backgroundColor: 'color-mix(in srgb, var(--warning) 10%, transparent)',
                color: 'var(--warning-text)',
                border: '1px solid color-mix(in srgb, var(--warning) 20%, transparent)',
                '& .MuiAlert-icon': { color: 'var(--warning)' }
            }}
        >
            <AlertTitle className="font-bold">AMFI Categorization Update Needed</AlertTitle>
            Data for <strong>{periodLabel}</strong> is missing. This might affect the accuracy of your market cap distribution.
            <div className="mt-2">
                <Link 
                    href="/settings" 
                    className="text-xs font-bold uppercase tracking-wider bg-warning/20 px-3 py-1 rounded-full hover:bg-warning/30 transition-colors inline-block"
                >
                    Upload Now
                </Link>
            </div>
        </Alert>
    );
}
