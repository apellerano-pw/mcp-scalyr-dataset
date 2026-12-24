import { ApplicationError } from '../application/errors.js';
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
} from '../application/ports/outbound/DatasetLogPort.js';
import {
  createLogEvent,
  type LogEvent,
} from '../domain/LogEvent.js';
import { OutputLimits } from '../domain/OutputLimits.js';
import {
  BaseClient,
  extractWaitSeconds,
  sleep,
  type BaseClientConfig,
} from './base-client.js';

export type DatasetHttpAdapterConfig = BaseClientConfig & {
  baseUrl: string;
  token: string;
  sleepFn?: (ms: number) => Promise<void>;
};

type DatasetMatch = {
  timestamp?: string | number;
  severity?: number;
  message?: string;
  session?: string;
  attributes?: Record<string, unknown>;
};

type DatasetQueryResponse = {
  status?: string;
  matches?: DatasetMatch[];
  sessions?: Record<string, { serverHost?: string; host?: string }>;
  continuationToken?: string;
  cpuUsage?: number;
};

type DatasetNumericResponse = {
  status?: string;
  values?: Array<number | null>;
  cpuUsage?: number;
};

type DatasetFacetResponse = {
  status?: string;
  values?: Array<{ value?: string; count?: number }>;
  matchCount?: number;
  cpuUsage?: number;
};

type DatasetPowerColumn = string | { name?: string };

type DatasetPowerCell =
  | null
  | string
  | number
  | boolean
  | { special?: string; name?: string };

type DatasetPowerResponse = {
  status?: string;
  columns?: DatasetPowerColumn[];
  values?: DatasetPowerCell[][];
  cpuUsage?: number;
};

export class DatasetHttpAdapter extends BaseClient implements DatasetLogPort {
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly sleepFn: (ms: number) => Promise<void>;

  constructor(config: DatasetHttpAdapterConfig) {
    super(config);
    this.baseUrl = validateDatasetBaseUrl(config.baseUrl);
    this.token = config.token;
    this.sleepFn = config.sleepFn ?? sleep;
  }

  protected headers(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
  }

  async search(query: LogSearchQuery): Promise<LogSearchPage> {
    const body: Record<string, unknown> = {
      queryType: 'log',
      filter: query.filter,
      startTime: query.window.startTime,
      endTime: query.window.endTime,
      maxCount: query.maxCount,
      pageMode: query.pageMode,
      priority: query.priority,
    };
    if (query.columns.length > 0) {
      body.columns = query.columns.join(',');
    }
    if (query.continuationToken) {
      body.continuationToken = query.continuationToken;
    }

    const data = await this.postWithRetry<DatasetQueryResponse>(
      '/api/query',
      body,
    );
    return {
      events: (data.matches ?? []).map((match) =>
        toDomainEvent(match, data.sessions),
      ),
      continuationToken: data.continuationToken,
      cpuUsage: data.cpuUsage,
    };
  }

  async count(query: LogCountQuery): Promise<LogCountPage> {
    const data = await this.postWithRetry<DatasetNumericResponse>(
      '/api/numericQuery',
      {
        queryType: 'numeric',
        filter: query.filter,
        function: 'count',
        buckets: 1,
        startTime: query.window.startTime,
        endTime: query.window.endTime,
        priority: query.priority,
      },
    );
    const raw = data.values?.[0];
    return {
      count: typeof raw === 'number' && Number.isFinite(raw) ? raw : 0,
      cpuUsage: data.cpuUsage,
    };
  }

  async facets(query: LogFacetQuery): Promise<LogFacetPage> {
    const data = await this.postWithRetry<DatasetFacetResponse>(
      '/api/facetQuery',
      {
        queryType: 'facet',
        filter: query.filter,
        field: query.field,
        maxCount: query.maxValues,
        startTime: query.window.startTime,
        endTime: query.window.endTime,
        priority: query.priority,
      },
    );
    return {
      values: (data.values ?? []).map((item) => ({
        value: String(item.value ?? ''),
        count: typeof item.count === 'number' ? item.count : 0,
      })),
      matchCount: data.matchCount ?? 0,
      cpuUsage: data.cpuUsage,
    };
  }

  async powerQuery(query: LogPowerQuery): Promise<LogPowerQueryPage> {
    const data = await this.postWithRetry<DatasetPowerResponse>(
      '/api/powerQuery',
      {
        query: query.query,
        startTime: query.window.startTime,
        endTime: query.window.endTime,
        priority: query.priority,
      },
    );
    const columns = (data.columns ?? []).map(mapPowerColumnName);
    const rows = (data.values ?? []).map((row) =>
      (Array.isArray(row) ? row : []).map(mapPowerCell),
    );
    return { columns, rows, cpuUsage: data.cpuUsage };
  }

  private async postWithRetry<T>(
    path: string,
    body: Record<string, unknown>,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    let attempt = 0;
    while (true) {
      try {
        return await this.fetchJson<T>(url, {
          method: 'POST',
          body: JSON.stringify(body),
        });
      } catch (error) {
        const retryable =
          error instanceof ApplicationError &&
          (error.code === 'RATE_LIMIT' || error.code === 'UPSTREAM') &&
          attempt === 0 &&
          shouldRetry(error);
        if (!retryable) throw error;

        const waitSeconds =
          error instanceof ApplicationError && error.waitSeconds
            ? error.waitSeconds
            : 1;
        await this.sleepFn(waitSeconds * 1000);
        attempt += 1;
      }
    }
  }
}

function shouldRetry(error: ApplicationError): boolean {
  if (error.code === 'RATE_LIMIT') return true;
  return /HTTP 502|HTTP 503/.test(error.message);
}

export function validateDatasetBaseUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new ApplicationError(
      'DATASET_BASE_URL must be a valid HTTPS URL',
      'INVALID',
    );
  }
  if (url.protocol !== 'https:') {
    throw new ApplicationError(
      'DATASET_BASE_URL must use https (http is rejected)',
      'INVALID',
    );
  }
  if (url.username || url.password) {
    throw new ApplicationError(
      'DATASET_BASE_URL must not include username/password userinfo',
      'INVALID',
    );
  }
  if (
    (url.origin !== 'https://app.scalyr.com' &&
      url.origin !== 'https://app.eu.scalyr.com') ||
    url.href !== `${url.origin}/`
  ) {
    throw new ApplicationError(
      'DATASET_BASE_URL must be https://app.scalyr.com or https://app.eu.scalyr.com',
      'INVALID',
    );
  }
  return url.origin;
}

function toDomainEvent(
  match: DatasetMatch,
  sessions?: DatasetQueryResponse['sessions'],
): LogEvent {
  const attrs = flattenAttributes(match.attributes);
  const sessionKey = match.session;
  const sessionHost =
    sessionKey && sessions?.[sessionKey]
      ? sessions[sessionKey].serverHost ?? sessions[sessionKey].host ?? ''
      : '';
  const logfile =
    attrs.logfile ??
    (typeof match.attributes?.logfile === 'string'
      ? match.attributes.logfile
      : '');

  return createLogEvent({
    timestampNs: String(match.timestamp ?? ''),
    severityCode: typeof match.severity === 'number' ? match.severity : 3,
    message: match.message ?? '',
    serverHost: sessionHost || attrs.serverHost || '',
    logfile,
    attributes: attrs,
  });
}

function flattenAttributes(
  attributes: Record<string, unknown> | undefined,
): Record<string, string> {
  if (!attributes) return {};
  const entries = Object.entries(attributes)
    .filter(([key]) => key !== 'logfile')
    .slice(0, OutputLimits.MAX_ATTR_KEYS)
    .map(([key, value]) => [
      key,
      String(value).slice(0, OutputLimits.MAX_ATTR_VALUE_CHARS),
    ]);
  return Object.fromEntries(entries);
}

const POWER_SPECIAL_CELLS = new Set(['NaN', '+infinity', '-infinity']);

function mapPowerColumnName(column: DatasetPowerColumn): string {
  if (typeof column === 'string') return column;
  if (column && typeof column === 'object' && column.name != null) {
    return String(column.name);
  }
  return String(column);
}

function mapPowerCell(cell: DatasetPowerCell): string {
  if (cell == null) return '';
  if (typeof cell === 'object') {
    if (
      typeof cell.special === 'string' &&
      POWER_SPECIAL_CELLS.has(cell.special)
    ) {
      return cell.special;
    }
    if (cell.name != null) return String(cell.name);
    return JSON.stringify(cell);
  }
  return String(cell);
}

export { extractWaitSeconds };
