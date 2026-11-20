import { OutputLimits } from '../domain/OutputLimits.js';
import { ApplicationError } from '../application/errors.js';

export type BaseClientConfig = {
  timeoutMs?: number;
};

const BEARER_RE = /Bearer\s+\S+/gi;
const TOKEN_FIELD_RE =
  /(?:api[_-]?key|token|passwd|password|secret)\s*[=:]\s*["']?[^\s"',}]+/gi;

export function sanitizeUpstreamBody(body: string): string {
  return body
    .replace(BEARER_RE, 'Bearer [REDACTED]')
    .replace(TOKEN_FIELD_RE, (match) => {
      const eq = match.search(/[=:]/);
      if (eq < 0) return '[REDACTED]';
      return `${match.slice(0, eq + 1)}[REDACTED]`;
    });
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class BaseClient {
  protected readonly timeoutMs: number;

  constructor(config: BaseClientConfig = {}) {
    this.timeoutMs = config.timeoutMs ?? OutputLimits.HTTP_TIMEOUT_MS;
  }

  protected headers(): Record<string, string> {
    throw new Error('Implement headers() in subclass');
  }

  protected async fetchJson<T>(
    url: string,
    init: RequestInit = {},
    timeoutMs = this.timeoutMs,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
        headers: { ...this.headers(), ...init.headers },
      });
      await this.assertOk(response, url);
      const data = (await response.json()) as T & { status?: string };
      this.assertApiStatus(data, url);
      return data;
    } catch (error) {
      if (error instanceof ApplicationError) throw error;
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ApplicationError(
          `Request timed out after ${timeoutMs}ms`,
          'TIMEOUT',
        );
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  protected assertApiStatus(data: { status?: string }, context: string): void {
    if (typeof data.status === 'string' && !data.status.startsWith('success')) {
      throw new ApplicationError(
        `${context}: DataSet status ${sanitizeUpstreamBody(data.status).slice(0, OutputLimits.ERROR_BODY_SNIPPET_CHARS)}`,
        'UPSTREAM',
      );
    }
  }

  protected async assertOk(response: Response, context: string): Promise<void> {
    if (response.ok) return;

    const status = response.status;
    const body = await response.text().catch(() => '');
    const snippet = sanitizeUpstreamBody(body).slice(
      0,
      OutputLimits.ERROR_BODY_SNIPPET_CHARS,
    );

    if (status === 401 || status === 403) {
      throw new ApplicationError(
        `${context}: HTTP ${status}. Check Log Read key and DATASET_BASE_URL.${snippet ? ` Body: ${snippet}` : ''}`,
        'UPSTREAM_AUTH',
      );
    }

    if (status === 429) {
      const waitSeconds = extractWaitSeconds(body);
      throw new ApplicationError(
        `${context}: HTTP 429 rate limited. Wait ${waitSeconds ?? 'a few'} seconds and narrow the filter.${snippet ? ` Body: ${snippet}` : ''}`,
        'RATE_LIMIT',
        waitSeconds,
      );
    }

    throw new ApplicationError(
      `${context}: HTTP ${status}.${snippet ? ` Body: ${snippet}` : ''}`,
      'UPSTREAM',
    );
  }
}

export function extractWaitSeconds(body: string): number | undefined {
  try {
    const parsed = JSON.parse(body) as {
      rateLimit?: { cpuUsageSecondsToWait?: number };
      cpuUsageSecondsToWait?: number;
    };
    const raw =
      parsed.rateLimit?.cpuUsageSecondsToWait ?? parsed.cpuUsageSecondsToWait;
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
      return Math.min(Math.ceil(raw), OutputLimits.MAX_RETRY_SLEEP_SECONDS);
    }
  } catch {
    // non-JSON body
  }
  return undefined;
}
