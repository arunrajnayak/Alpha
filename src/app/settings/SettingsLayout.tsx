'use client';

import { motion } from 'framer-motion';
import { ReactNode } from 'react';

const containerVariants = {
    hidden: { opacity: 0 },
    visible: { opacity: 1, transition: { staggerChildren: 0.035, duration: 0 } }
};

const itemVariants = {
    hidden: { opacity: 0, y: 6 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.18, ease: "easeOut" as const } }
};

export function SettingsContainer({ children }: { children: ReactNode }) {
    return (
        <motion.div
            className="page-stack"
            variants={containerVariants}
            initial="hidden"
            animate="visible"
        >
            <motion.div variants={itemVariants}>
                <h1 className="page-title">
                    <span className="gradient-text">Settings</span>
                </h1>
            </motion.div>
            {children}
        </motion.div>
    );
}

export function SettingsSection({ children, className = "" }: { children: ReactNode, className?: string }) {
    return (
        <motion.div variants={itemVariants} className={className}>
            {children}
        </motion.div>
    );
}
