'use client';

import { ActionButton } from '@/components/ui/Controls';
import React, { Component, ErrorInfo, ReactNode } from 'react';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faExclamationTriangle, faRefresh } from '@fortawesome/free-solid-svg-icons';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  /** Component name for error reporting */
  componentName?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Error Boundary component to catch JavaScript errors in child components.
 * Prevents the entire app from crashing when a component fails.
 *
 * Usage:
 * <ErrorBoundary componentName="EquityCurve">
 *   <EquityCurve data={data} />
 * </ErrorBoundary>
 */
export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    // Log error to console in development
    console.error(
      `[ErrorBoundary${this.props.componentName ? ` - ${this.props.componentName}` : ''}] Caught error:`,
      error
    );
    console.error('Component stack:', errorInfo.componentStack);

    // Call optional error handler
    this.props.onError?.(error, errorInfo);
  }

  handleRetry = (): void => {
    this.setState({ hasError: false, error: null });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      // Custom fallback if provided
      if (this.props.fallback) {
        return this.props.fallback;
      }

      // Default error UI
      return (
        <div className="mx-auto flex max-w-lg flex-col items-center gap-4 rounded-xl border border-destructive/20 bg-destructive/5 p-6 text-center">
          <FontAwesomeIcon icon={faExclamationTriangle} style={{ fontSize: 32, color: 'var(--destructive)' }} />
          <div className="grid place-items-center gap-2 p-6 text-center">
            <div className="text-lg font-bold text-loss">
              {this.props.componentName ? `Failed to load ${this.props.componentName}` : 'Something went wrong'}
            </div>
            <div className="text-sm text-muted-foreground">
              {this.state.error?.message || 'An unexpected error occurred'}
            </div>
          </div>
          <ActionButton className="gap-2 border border-border" onPress={this.handleRetry}>
            {<FontAwesomeIcon icon={faRefresh} />}
            Try Again
          </ActionButton>
        </div>
      );
    }

    return this.props.children;
  }
}

/**
 * Lightweight error boundary for chart components.
 * Shows a minimal error state that doesn't disrupt the layout.
 */
export function ChartErrorBoundary({ children, componentName }: { children: ReactNode; componentName: string }) {
  return (
    <ErrorBoundary
      componentName={componentName}
      fallback={
        <div className="grid place-items-center gap-2 p-6 text-center">
          <div className="text-sm text-muted-foreground">Unable to load {componentName}</div>
        </div>
      }
    >
      {children}
    </ErrorBoundary>
  );
}

export default ErrorBoundary;
