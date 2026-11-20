export const OutputLimits = {
  DEFAULT_MAX_EVENTS: 25,
  HARD_MAX_EVENTS: 50,
  DEFAULT_MESSAGE_CHARS: 400,
  HARD_MAX_MESSAGE_CHARS: 800,
  DEFAULT_FACET_VALUES: 20,
  HARD_MAX_FACET_VALUES: 50,
  DEFAULT_POWERQUERY_ROWS: 30,
  HARD_MAX_POWERQUERY_QUERY_CHARS: 2000,
  MAX_FILTER_CHARS: 1000,
  DEFAULT_START_TIME: '15m',
  DEFAULT_END_TIME: '0h',
  DEFAULT_PRIORITY: 'low' as const,
  MAX_ATTR_KEYS: 8,
  MAX_ATTR_VALUE_CHARS: 80,
  HTTP_TIMEOUT_MS: 30_000,
  ERROR_BODY_SNIPPET_CHARS: 300,
  REDACT_REPLACEMENT: '[REDACTED]',
  MAX_OUTPUT_CHARS: 12_000,
  MAX_RETRY_SLEEP_SECONDS: 5,
  DEFAULT_COLUMNS: [
    'timestamp',
    'severity',
    'serverHost',
    'logfile',
    'message',
  ] as const,
} as const;

export type Priority = 'low' | 'high';
export type PageMode = 'head' | 'tail';

export function clampMaxEvents(value: number | undefined): number {
  const raw = value ?? OutputLimits.DEFAULT_MAX_EVENTS;
  if (!Number.isFinite(raw) || raw < 1) {
    return OutputLimits.DEFAULT_MAX_EVENTS;
  }
  return Math.min(Math.floor(raw), OutputLimits.HARD_MAX_EVENTS);
}

export function clampFacetValues(value: number | undefined): number {
  const raw = value ?? OutputLimits.DEFAULT_FACET_VALUES;
  if (!Number.isFinite(raw) || raw < 1) {
    return OutputLimits.DEFAULT_FACET_VALUES;
  }
  return Math.min(Math.floor(raw), OutputLimits.HARD_MAX_FACET_VALUES);
}
