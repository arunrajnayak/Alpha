'use client';

import type { ReactNode } from 'react';
import { toast } from '@heroui/react';

export type NotifySeverity = 'success' | 'error' | 'warning' | 'info' | 'default';

export interface NotifyOptions {
  description?: ReactNode;
  timeout?: number;
  isLoading?: boolean;
  actionLabel?: string;
  onAction?: () => void;
  onClose?: () => void;
}

function mapVariant(severity: NotifySeverity): 'success' | 'danger' | 'warning' | 'accent' | 'default' {
  switch (severity) {
    case 'success':
      return 'success';
    case 'error':
      return 'danger';
    case 'warning':
      return 'warning';
    case 'info':
      return 'accent';
    default:
      return 'default';
  }
}

function buildOptions(severity: NotifySeverity, options?: NotifyOptions) {
  return {
    description: options?.description,
    variant: mapVariant(severity),
    timeout: options?.timeout ?? (severity === 'error' ? 6000 : 4000),
    isLoading: options?.isLoading,
    onClose: options?.onClose,
    actionProps:
      options?.actionLabel && options?.onAction
        ? {
            children: options.actionLabel,
            onPress: options.onAction,
          }
        : undefined,
  };
}

export const notify = {
  show(message: ReactNode, severity: NotifySeverity = 'default', options?: NotifyOptions) {
    return toast(message, buildOptions(severity, options));
  },
  success(message: ReactNode, options?: NotifyOptions) {
    return toast.success(message, {
      description: options?.description,
      timeout: options?.timeout ?? 4000,
      onClose: options?.onClose,
    });
  },
  error(message: ReactNode, options?: NotifyOptions) {
    return toast.danger(message, {
      description: options?.description,
      timeout: options?.timeout ?? 6000,
      onClose: options?.onClose,
      actionProps:
        options?.actionLabel && options?.onAction
          ? { children: options.actionLabel, onPress: options.onAction }
          : undefined,
    });
  },
  warning(message: ReactNode, options?: NotifyOptions) {
    return toast.warning(message, {
      description: options?.description,
      timeout: options?.timeout ?? 5000,
      onClose: options?.onClose,
    });
  },
  info(message: ReactNode, options?: NotifyOptions) {
    return toast.info(message, {
      description: options?.description,
      timeout: options?.timeout ?? 4000,
      isLoading: options?.isLoading,
      onClose: options?.onClose,
    });
  },
  update(id: string, message: ReactNode, severity: NotifySeverity = 'info', options?: NotifyOptions) {
    return toast.update(id, message, buildOptions(severity, options));
  },
  close(id: string) {
    toast.close(id);
  },
  clear() {
    toast.clear();
  },
};
