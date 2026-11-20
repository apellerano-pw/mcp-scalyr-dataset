import type { LogEvent } from '../../../domain/LogEvent.js';
import type { PageMode, Priority } from '../../../domain/OutputLimits.js';
import type { QueryWindow } from '../../../domain/QueryWindow.js';

export type LogSearchQuery = {
  filter: string;
  window: QueryWindow;
  maxCount: number;
  pageMode: PageMode;
  columns: string[];
  priority: Priority;
  continuationToken?: string;
};

export type LogSearchPage = {
  events: LogEvent[];
  continuationToken?: string;
  cpuUsage?: number;
};

export type LogCountQuery = {
  filter: string;
  window: QueryWindow;
  priority: Priority;
};

export type LogCountPage = {
  count: number;
  cpuUsage?: number;
};

export type LogFacetQuery = {
  filter: string;
  field: string;
  window: QueryWindow;
  maxValues: number;
  priority: Priority;
};

export type LogFacetValue = {
  value: string;
  count: number;
};

export type LogFacetPage = {
  values: LogFacetValue[];
  matchCount: number;
  cpuUsage?: number;
};

export type LogPowerQuery = {
  query: string;
  window: QueryWindow;
  priority: Priority;
};

export type LogPowerQueryPage = {
  columns: string[];
  rows: string[][];
  cpuUsage?: number;
};

export interface DatasetLogPort {
  search(query: LogSearchQuery): Promise<LogSearchPage>;
  count(query: LogCountQuery): Promise<LogCountPage>;
  facets(query: LogFacetQuery): Promise<LogFacetPage>;
  powerQuery(query: LogPowerQuery): Promise<LogPowerQueryPage>;
}
