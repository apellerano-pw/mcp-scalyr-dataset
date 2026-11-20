export type LogSeverity =
  | 'finest'
  | 'trace'
  | 'debug'
  | 'info'
  | 'warn'
  | 'error'
  | 'fatal'
  | 'unknown';

export type LogEvent = {
  timestampNs: string;
  timestampIso: string;
  severity: LogSeverity;
  severityCode: number;
  message: string;
  serverHost: string;
  logfile: string;
  attributes: Record<string, string>;
};

const SEVERITY_LABELS: Record<number, LogSeverity> = {
  0: 'finest',
  1: 'trace',
  2: 'debug',
  3: 'info',
  4: 'warn',
  5: 'error',
  6: 'fatal',
};

export function severityFromCode(code: number): LogSeverity {
  return SEVERITY_LABELS[code] ?? 'unknown';
}

const NS_PER_MS = 1_000_000n;

export function timestampNsToIso(timestampNs: string): string {
  try {
    const asBigInt = BigInt(timestampNs.trim());
    if (asBigInt <= 0n) {
      return timestampNs.slice(0, 32);
    }
    const millis = Number(asBigInt / NS_PER_MS);
    const date = new Date(millis);
    if (Number.isNaN(date.getTime())) {
      return timestampNs.slice(0, 32);
    }
    return date.toISOString();
  } catch {
    return timestampNs.slice(0, 32);
  }
}

export function createLogEvent(input: {
  timestampNs: string;
  severityCode: number;
  message: string;
  serverHost?: string;
  logfile?: string;
  attributes?: Record<string, string>;
}): LogEvent {
  return {
    timestampNs: input.timestampNs,
    timestampIso: timestampNsToIso(input.timestampNs),
    severity: severityFromCode(input.severityCode),
    severityCode: input.severityCode,
    message: input.message,
    serverHost: input.serverHost ?? '',
    logfile: input.logfile ?? '',
    attributes: input.attributes ?? {},
  };
}
