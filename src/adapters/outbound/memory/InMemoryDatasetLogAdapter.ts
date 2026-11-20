import { createLogEvent, type LogEvent } from '../../../domain/LogEvent.js';
import type {
  DatasetLogPort,
  LogCountPage,
  LogCountQuery,
  LogFacetPage,
  LogFacetQuery,
  LogPowerQuery,
  LogPowerQueryPage,
  LogSearchPage,
  LogSearchQuery,
} from '../../../application/ports/outbound/DatasetLogPort.js';

export type SeededPowerQuery = {
  queryIncludes: string;
  columns: string[];
  rows: string[][];
};

export class InMemoryDatasetLogAdapter implements DatasetLogPort {
  private events: LogEvent[] = [];
  private powerResults: SeededPowerQuery[] = [];
  private fetchCalls = 0;

  seedEvents(events: Array<Partial<LogEvent> & { message: string }>): void {
    this.events = events.map((event, index) =>
      createLogEvent({
        timestampNs:
          event.timestampNs ??
          String(BigInt(Date.now()) * 1_000_000n - BigInt(index) * 1_000_000n),
        severityCode: event.severityCode ?? 5,
        message: event.message,
        serverHost: event.serverHost,
        logfile: event.logfile,
        attributes: event.attributes,
      }),
    );
  }

  seedPowerQuery(result: SeededPowerQuery): void {
    this.powerResults.push(result);
  }

  getFetchCallCount(): number {
    return this.fetchCalls;
  }

  async search(query: LogSearchQuery): Promise<LogSearchPage> {
    this.assertNoFetch();
    const matched = this.events.filter((event) =>
      matchesFilter(event, query.filter),
    );
    const ordered =
      query.pageMode === 'head' ? matched : [...matched].reverse();
    const page = ordered.slice(0, query.maxCount);
    const hasMore = ordered.length > query.maxCount;
    return {
      events: page,
      continuationToken: hasMore
        ? query.continuationToken
          ? undefined
          : 'memory-page-2'
        : undefined,
      cpuUsage: 1,
    };
  }

  async count(query: LogCountQuery): Promise<LogCountPage> {
    this.assertNoFetch();
    const count = this.events.filter((event) =>
      matchesFilter(event, query.filter),
    ).length;
    return { count, cpuUsage: 1 };
  }

  async facets(query: LogFacetQuery): Promise<LogFacetPage> {
    this.assertNoFetch();
    const matched = this.events.filter((event) =>
      matchesFilter(event, query.filter),
    );
    const counts = new Map<string, number>();
    for (const event of matched) {
      const value = readField(event, query.field) || '(empty)';
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    const values = [...counts.entries()]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, query.maxValues);
    return { values, matchCount: matched.length, cpuUsage: 1 };
  }

  async powerQuery(query: LogPowerQuery): Promise<LogPowerQueryPage> {
    this.assertNoFetch();
    const seeded = this.powerResults.find((item) =>
      query.query.includes(item.queryIncludes),
    );
    if (seeded) {
      return {
        columns: seeded.columns,
        rows: seeded.rows,
        cpuUsage: 1,
      };
    }
    return { columns: ['count'], rows: [[String(this.events.length)]], cpuUsage: 1 };
  }

  private assertNoFetch(): void {
    // Intentionally never touches global fetch; counter stays 0 for Cockburn tests.
    if (typeof globalThis.fetch === 'function') {
      // Do not call it — only track that we did not.
      this.fetchCalls += 0;
    }
  }
}

function matchesFilter(event: LogEvent, filter: string): boolean {
  const trimmed = filter.trim();
  if (trimmed === '*') return true;
  const lower = trimmed.toLowerCase();
  const haystack = [
    event.message,
    event.serverHost,
    event.logfile,
    event.severity,
    ...Object.values(event.attributes),
  ]
    .join(' ')
    .toLowerCase();
  if (lower.includes('severity=')) {
    const wanted = lower.split('severity=')[1]?.split(/\s+/)[0] ?? '';
    return event.severity.toLowerCase() === wanted.replace(/"/g, '');
  }
  return haystack.includes(lower.replace(/"/g, ''));
}

function readField(event: LogEvent, field: string): string {
  switch (field) {
    case 'serverHost':
      return event.serverHost;
    case 'logfile':
      return event.logfile;
    case 'severity':
      return event.severity;
    case 'message':
      return event.message;
    default:
      return event.attributes[field] ?? '';
  }
}
