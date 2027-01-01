'use client';

import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSocketState } from '@/hooks/use-live-riders';
import { retrySocket, type SocketState } from '@/lib/socket';
import { cn } from '@/lib/utils';

const LOOK: Record<SocketState, { label: string; dot: string; pulse?: boolean }> = {
  idle: { label: 'Not connected', dot: 'bg-zinc-400' },
  connecting: { label: 'Connecting…', dot: 'bg-amber-500', pulse: true },
  connected: { label: 'Live', dot: 'bg-green-600' },
  reconnecting: { label: 'Reconnecting…', dot: 'bg-amber-500', pulse: true },
  disconnected: { label: 'Disconnected', dot: 'bg-red-600' },
};

/** Shows whether live updates are flowing. */
export function ConnectionBadge() {
  const state = useSocketState();
  const look = LOOK[state];
  return (
    <div className="flex items-center gap-2">
      <span
        role="status"
        aria-live="polite"
        className="inline-flex items-center gap-2 rounded-full border bg-background px-3 py-1 text-sm font-medium"
      >
        <span
          className={cn('size-2.5 rounded-full', look.dot, look.pulse && 'animate-pulse')}
          aria-hidden
        />
        {look.label}
      </span>
      {state === 'disconnected' ? (
        <Button variant="outline" size="sm" onClick={retrySocket}>
          <RefreshCw /> Retry
        </Button>
      ) : null}
    </div>
  );
}
