import type { LogEvent } from '../../../domain/LogEvent.js';
import type { PageMode, Priority } from '../../../domain/OutputLimits.js';

export type SearchLogsInput = {
  filter: string;
  startTime?: string;
  endTime?: string;
  maxCount?: number;
  pageMode?: PageMode;
  columns?: string[];
  continuationToken?: string;
  priority?: Priority;
  /** Test-only epoch-ms snapshot clock; production uses Date.now(). */
  nowMs?: number;
};

export type SearchLogsOutput = {
  events: LogEvent[];
  continuationToken?: string;
  cpuUsage?: number;
  filter: string;
  windowLabel: string;
  startTime: string;
  endTime: string;
  pageMode: PageMode;
  maxCount: number;
  hasMore: boolean;
};

export interface SearchLogs {
  execute(input: SearchLogsInput): Promise<SearchLogsOutput>;
}
