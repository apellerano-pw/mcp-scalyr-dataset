import { DomainError } from './errors.js';
import { OutputLimits } from './OutputLimits.js';

const RELATIVE_TIME_RE = /^(\d+)([smhdw])$/i;

const RELATIVE_UNIT_MS: Record<string, number> = {
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
  w: 604_800_000,
};

export type QueryWindow = {
  startTime: string;
  endTime: string;
};

export function createQueryWindow(input?: {
  startTime?: string;
  endTime?: string;
}): QueryWindow {
  return {
    startTime: input?.startTime?.trim() || OutputLimits.DEFAULT_START_TIME,
    endTime: input?.endTime?.trim() || OutputLimits.DEFAULT_END_TIME,
  };
}

export function isRelativeTime(value: string): boolean {
  return RELATIVE_TIME_RE.test(value.trim());
}

/**
 * Snapshot relative DataSet times (15m / 0h) to epoch-ms digit strings.
 * Absolute inputs pass through unchanged. nowMs is a value for tests — not a ClockPort.
 */
export function resolveWindow(
  window: QueryWindow,
  nowMs: number = Date.now(),
): QueryWindow {
  return {
    startTime: resolveTimeValue(window.startTime, nowMs),
    endTime: resolveTimeValue(window.endTime, nowMs),
  };
}

function resolveTimeValue(value: string, nowMs: number): string {
  const trimmed = value.trim();
  const match = RELATIVE_TIME_RE.exec(trimmed);
  if (!match) return trimmed;
  const amount = Number(match[1]);
  const unit = match[2]!.toLowerCase();
  const unitMs = RELATIVE_UNIT_MS[unit];
  if (unitMs == null || !Number.isFinite(amount)) return trimmed;
  return String(nowMs - amount * unitMs);
}

/**
 * DataSet docs: continuationToken requires absolute start/end times.
 */
export function assertAbsoluteWindowForContinuation(window: QueryWindow): void {
  if (isRelativeTime(window.startTime) || isRelativeTime(window.endTime)) {
    throw new DomainError(
      'continuation_token requires absolute start_time and end_time (not relative forms like 15m / 1h / 7d)',
    );
  }
}

export function formatWindowLabel(window: QueryWindow): string {
  return `${window.startTime} → ${window.endTime}`;
}
