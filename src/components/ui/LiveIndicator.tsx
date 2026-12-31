'use client';

import React from 'react';
import { Tooltip } from '@heroui/react';
import { useLiveData } from '@/context/LiveDataContext';

interface LiveIndicatorProps {
  showStreamingStatus?: boolean;
}

/**
 * Live indicator component that shows streaming status.
 */
export default function LiveIndicator({ showStreamingStatus = true }: LiveIndicatorProps) {
  const { isStreaming, streamStatus, streamingEnabled } = useLiveData();

  const getIndicatorStyle = () => {
    if (!streamingEnabled) {
      return {
        bgClass: 'bg-primary/10',
        borderClass: 'border-primary/20',
        dotClass: 'bg-primary-text',
        dotPingClass: 'bg-primary-text',
        textClass: 'text-primary-text',
        label: 'Polling',
      };
    }

    switch (streamStatus) {
      case 'connected':
        return {
          bgClass: 'bg-positive/10',
          borderClass: 'border-positive/20',
          dotClass: 'bg-positive',
          dotPingClass: 'bg-positive-text',
          textClass: 'text-positive-text',
          label: 'Live',
        };
      case 'connecting':
      case 'reconnecting':
        return {
          bgClass: 'bg-notice/10',
          borderClass: 'border-notice/20',
          dotClass: 'bg-notice',
          dotPingClass: 'bg-notice-text',
          textClass: 'text-notice-text',
          label: streamStatus === 'connecting' ? 'Connecting' : 'Reconnecting',
        };
      case 'error':
        return {
          bgClass: 'bg-destructive/10',
          borderClass: 'border-destructive/20',
          dotClass: 'bg-destructive',
          dotPingClass: 'bg-loss',
          textClass: 'text-loss',
          label: 'Error',
        };
      default:
        return {
          bgClass: 'bg-dim/10',
          borderClass: 'border-dim/20',
          dotClass: 'bg-dim',
          dotPingClass: 'bg-muted-foreground',
          textClass: 'text-muted-foreground',
          label: 'Offline',
        };
    }
  };

  const style = getIndicatorStyle();
  const shouldPing =
    streamStatus === 'connected' || streamStatus === 'connecting' || streamStatus === 'reconnecting';

  const tooltipText = isStreaming
    ? 'Real-time streaming via WebSocket'
    : streamingEnabled
    ? `Stream status: ${streamStatus}`
    : 'Polling mode (updates every 30s)';

  return (
    <Tooltip delay={150}>
      <Tooltip.Trigger className="inline-flex">
        <div className={`flex items-center gap-2 px-3 py-1 rounded-full ${style.bgClass} border ${style.borderClass}`}>
          <span className="relative flex h-2 w-2">
            {shouldPing && (
              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${style.dotPingClass} opacity-75`} />
            )}
            <span className={`relative inline-flex rounded-full h-2 w-2 ${style.dotClass}`} />
          </span>
          <span className={`text-xs font-semibold ${style.textClass} tracking-wide uppercase`}>
            {showStreamingStatus ? style.label : 'Live'}
          </span>
        </div>
      </Tooltip.Trigger>
      <Tooltip.Content placement="bottom" className="alpha-popover text-xs px-2.5 py-1.5">
        {tooltipText}
      </Tooltip.Content>
    </Tooltip>
  );
}
