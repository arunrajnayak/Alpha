'use client';

import { ReactNode } from 'react';
import { RevealCard, RevealGroup } from '@/components/ui/MotionPrimitives';

export function SettingsContainer({ children }: { children: ReactNode }) {
    return (
        <RevealGroup immediate stagger={0.11} className="page-stack">
            <h1 className="page-title">
                <span className="gradient-text">Settings</span>
            </h1>
            {children}
        </RevealGroup>
    );
}

export function SettingsSection({ children, className = "" }: { children: ReactNode, className?: string }) {
    return (
        <RevealCard grouped className={className}>
            {children}
        </RevealCard>
    );
}
