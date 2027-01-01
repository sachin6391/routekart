import type { OrderStatus, TrackingStep } from '@routekart/shared';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatTime } from '@/lib/format';

/** The four steps a customer cares about, and which order statuses reach each. */
const STEPS: { label: string; reachedBy: readonly OrderStatus[] }[] = [
  { label: 'Placed', reachedBy: ['CREATED'] },
  { label: 'Picked up', reachedBy: ['PICKED_UP'] },
  { label: 'On the way', reachedBy: ['OUT_FOR_DELIVERY'] },
  { label: 'Delivered', reachedBy: ['DELIVERED'] },
];

const STEP_OF: Partial<Record<OrderStatus, number>> = {
  CREATED: 0,
  ASSIGNED: 0,
  PICKED_UP: 1,
  OUT_FOR_DELIVERY: 2,
  DELIVERED: 3,
};

/** When the order first reached a step (the latest entry, if it went back and forth). */
function reachedAt(history: TrackingStep[], statuses: readonly OrderStatus[]): string | null {
  const hit = history.filter((h) => statuses.includes(h.status)).at(-1);
  return hit ? formatTime(hit.at) : null;
}

/** Index of the last step the order reached, for FAILED/CANCELLED from its history. */
function currentStep(status: OrderStatus, history: TrackingStep[]): number {
  const direct = STEP_OF[status];
  if (direct !== undefined) return direct;
  return Math.max(0, ...history.map((h) => STEP_OF[h.status] ?? 0));
}

export function StatusSteps({ status, history }: { status: OrderStatus; history: TrackingStep[] }) {
  const current = currentStep(status, history);
  const stopped = status === 'FAILED' || status === 'CANCELLED';

  return (
    <ol className="grid grid-cols-4 gap-1" aria-label="Order progress">
      {STEPS.map((step, i) => {
        const done = i <= current && !(stopped && i > current);
        const active = i === current && !stopped && status !== 'DELIVERED';
        const time = done ? reachedAt(history, step.reachedBy) : null;
        return (
          <li key={step.label} className="flex flex-col items-center gap-1.5 text-center">
            <div className="flex w-full items-center">
              <span
                className={cn(
                  'h-1 flex-1',
                  i === 0 ? 'invisible' : done ? 'bg-green-600' : 'bg-zinc-200',
                )}
              />
              <span
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold',
                  done
                    ? 'border-green-600 bg-green-600 text-white'
                    : 'border-zinc-300 bg-white text-zinc-400',
                  active && 'ring-4 ring-green-600/25',
                )}
                aria-current={active ? 'step' : undefined}
              >
                {done ? <Check className="size-4" aria-hidden /> : i + 1}
              </span>
              <span
                className={cn(
                  'h-1 flex-1',
                  i === STEPS.length - 1
                    ? 'invisible'
                    : i < current
                      ? 'bg-green-600'
                      : 'bg-zinc-200',
                )}
              />
            </div>
            <span
              className={cn(
                'text-xs leading-tight font-medium',
                done ? 'text-zinc-900' : 'text-zinc-500',
              )}
            >
              {step.label}
            </span>
            <span className="h-4 text-[11px] text-zinc-500 tabular-nums">{time ?? ''}</span>
          </li>
        );
      })}
    </ol>
  );
}
