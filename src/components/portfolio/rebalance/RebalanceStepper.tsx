'use client';

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck } from '@fortawesome/free-solid-svg-icons';

interface RebalanceStepperProps {
  activeStep: 1 | 2;
  onStepClick?: (step: 1 | 2) => void;
  canNavigateToStep?: (step: 1 | 2) => boolean;
}

const STEPS = [
  { step: 1, title: 'Plan & Fund' },
  { step: 2, title: 'Refine & Send to Kite' },
] as const;

export default function RebalanceStepper({ 
  activeStep, 
  onStepClick,
  canNavigateToStep 
}: RebalanceStepperProps) {
  return (
    <Box component="nav" aria-label="Rebalance progress" sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 2 } }}>
      {STEPS.map((s, idx) => {
        const isCurrent = activeStep === s.step;
        const isCompleted = activeStep > s.step;
        const isClickable = canNavigateToStep ? canNavigateToStep(s.step) : s.step <= activeStep;

        return (
          <Box key={s.step} sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 1.5 } }}>
            <Box
              component="button"
              type="button"
              disabled={!isClickable}
              aria-label={s.title}
              aria-current={isCurrent ? 'step' : undefined}
              onClick={() => isClickable && onStepClick?.(s.step)}
              sx={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: 1,
                background: 'none',
                border: 'none',
                padding: 0,
                cursor: isClickable ? 'pointer' : 'default',
                opacity: isCurrent || isCompleted ? 1 : 0.45,
                transition: 'all 0.2s',
                '&:hover': isClickable ? { opacity: 0.9 } : {},
                '&:focus-visible': { outline: '2px solid var(--primary-text)', outlineOffset: 3, borderRadius: 1 }
              }}
            >
              {/* Step indicator circle */}
              <Box sx={{ 
                width: 24, 
                height: 24, 
                borderRadius: '50%', 
                bgcolor: isCompleted ? 'color-mix(in srgb, var(--positive) 20%, transparent)' : isCurrent ? 'var(--primary-strong)' : 'var(--glass-edge)',
                color: isCompleted ? 'var(--positive-text)' : 'var(--highlight)',
                border: isCompleted ? '1px solid color-mix(in srgb, var(--positive-text) 40%, transparent)' : isCurrent ? '1px solid color-mix(in srgb, var(--primary) 60%, transparent)' : '1px solid var(--border)',
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                fontSize: '0.75rem',
                fontWeight: 700,
                boxShadow: isCurrent ? '0 0 10px color-mix(in srgb, var(--primary-strong) 40%, transparent)' : 'none'
              }}>
                {isCompleted ? <FontAwesomeIcon icon={faCheck} size="xs" /> : s.step}
              </Box>

              {/* Title */}
              <Typography sx={{ 
                display: { xs: 'none', sm: 'block' },
                fontSize: '0.8rem', 
                fontWeight: isCurrent ? 700 : 500, 
                color: isCurrent ? 'var(--highlight)' : isCompleted ? 'var(--subtle)' : 'var(--axis-secondary)',
                lineHeight: 1
              }}>
                {s.step}. {s.title}
              </Typography>
            </Box>

            {/* Connecting arrow */}
            {idx < STEPS.length - 1 && (
              <Box sx={{ 
                width: { xs: 12, sm: 20 }, 
                height: 1, 
                bgcolor: isCompleted ? 'color-mix(in srgb, var(--positive-text) 40%, transparent)' : 'var(--border)'
              }} />
            )}
          </Box>
        );
      })}
    </Box>
  );
}
