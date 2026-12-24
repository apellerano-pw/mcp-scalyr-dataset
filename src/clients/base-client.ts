import { OutputLimits } from '../domain/OutputLimits.js';
import { ApplicationError } from '../application/errors.js';

export type BaseClientConfig = {
  timeoutMs?: number;
};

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
        redirect: 'error',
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
      throw new ApplicationError(
        error instanceof SyntaxError
          ? 'DataSet returned invalid JSON'
          : 'DataSet request failed',
        'UPSTREAM',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  protected assertApiStatus(data: { status?: string }, context: string): void {
    if (typeof data.status === 'string' && !data.status.startsWith('success')) {
      throw new ApplicationError(
        `${context}: DataSet reported an unsuccessful status`,
        'UPSTREAM',
      );
    }
  }

  protected async assertOk(response: Response, context: string): Promise<void> {
    if (response.ok) return;

    const status = response.status;
    if (status !== 429) await response.body?.cancel();

    if (status === 401 || status === 403) {
      throw new ApplicationError(
        `${context}: HTTP ${status}. Check Log Read key and DATASET_BASE_URL.`,
        'UPSTREAM_AUTH',
      );
    }

    if (status === 429) {
      const waitSeconds = extractWaitSeconds(await response.text());
      throw new ApplicationError(
        `${context}: HTTP 429 rate limited. Wait ${waitSeconds ?? 'a few'} seconds and narrow the filter.`,
        'RATE_LIMIT',
        waitSeconds,
      );
    }

    throw new ApplicationError(
      `${context}: HTTP ${status}.`,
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
