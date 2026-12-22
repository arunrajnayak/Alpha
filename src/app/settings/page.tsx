import { Suspense } from 'react';
import InViewChart from '@/components/ui/InViewChart';

import SettingsClient from './SettingsClient';
import CorporateActionsCard from './CorporateActionsCard';
import SymbolMappingsCard from './SymbolMappingsCard';
import AMFICard from './AMFICard';
import DividendsCard from './DividendsCard';
import { getDataLockDate } from '@/app/actions/settings';
import { getCorporateActions } from '@/app/actions';
import { getSymbolMappings } from '@/app/actions/symbol-mappings';
import { getDataFreshness } from '@/app/actions/screener';
import { SettingsContainer, SettingsSection } from './SettingsLayout';

export const dynamic = 'force-dynamic';

async function MainSettings() {
    const [date, freshness] = await Promise.all([getDataLockDate(), getDataFreshness()]);
    return <SettingsClient initialDataLockDate={date} freshness={freshness} />;
}

async function Mappings() {
    return <SymbolMappingsCard initialMappings={await getSymbolMappings()} />;
}

async function Actions() {
    return <CorporateActionsCard initialActions={await getCorporateActions()} />;
}

const placeholder = <div role="status" className="glass-card panel-body animate-pulse">Loading settings…</div>;

export default function SettingsPage() {
    return (
        <SettingsContainer>
            <Suspense fallback={placeholder}><MainSettings /></Suspense>
            <SettingsSection>
                <div className="panel-grid grid-cols-1 lg:grid-cols-2">
                    <InViewChart minHeight={180}><AMFICard /></InViewChart>
                    <InViewChart minHeight={180}><DividendsCard /></InViewChart>
                    <Suspense fallback={placeholder}><Mappings /></Suspense>
                    <Suspense fallback={placeholder}><Actions /></Suspense>
                </div>
            </SettingsSection>
        </SettingsContainer>
    );
}
