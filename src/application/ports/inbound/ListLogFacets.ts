import type { Priority } from '../../../domain/OutputLimits.js';

export type ListLogFacetsInput = {
  filter: string;
  field: string;
  startTime?: string;
  endTime?: string;
  maxValues?: number;
  priority?: Priority;
};

export type ListLogFacetsOutput = {
  field: string;
  values: Array<{ value: string; count: number }>;
  matchCount: number;
  filter: string;
  windowLabel: string;
  cpuUsage?: number;
};

export interface ListLogFacets {
  execute(input: ListLogFacetsInput): Promise<ListLogFacetsOutput>;
}
