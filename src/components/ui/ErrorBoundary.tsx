'use client';

import React, { Component, ErrorInfo, ReactNode } from 'react';
import { Button } from '@heroui/react';
import { RefreshCw, TriangleAlert } from 'lucide-react';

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

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error(`[ErrorBoundary${this.props.componentName ? ` - ${this.props.componentName}` : ''}] Caught error:`, error);
    console.error('Component stack:', errorInfo.componentStack);
    this.props.onError?.(error, errorInfo);
  }

  handleRetry = (): void => {
    this.setState({ hasError: false, error: null });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="p-6 text-center bg-destructive/5 border border-destructive/20 rounded-xl min-h-[200px] flex flex-col items-center justify-center gap-4">
          <TriangleAlert className="size-8 text-destructive" aria-hidden />
          <div>
            <h3 className="text-base font-semibold text-loss mb-1">
              {this.props.componentName
                ? `Failed to load ${this.props.componentName}`
                : 'Something went wrong'}
            </h3>
            <p className="text-sm text-muted-foreground">
              {this.state.error?.message || 'An unexpected error occurred'}
            </p>
          </div>
          <Button variant="outline" size="sm" onPress={this.handleRetry}>
            <RefreshCw className="size-3.5" aria-hidden />
            Try Again
          </Button>
        </div>
      );
    }

    return this.props.children;
  }
}

export function ChartErrorBoundary({
  children,
  componentName,
}: {
  children: ReactNode;
  componentName: string;
}) {
  return (
    <ErrorBoundary
      componentName={componentName}
      fallback={
        <div className="w-full h-full min-h-[300px] flex items-center justify-center bg-shadow-ink/20 rounded-lg border border-dashed border-border">
          <p className="text-sm text-muted-foreground">Unable to load {componentName}</p>
        </div>
      }
    >
      {children}
    </ErrorBoundary>
  );
}

export default ErrorBoundary;
