import type { Priority } from '../../../domain/OutputLimits.js';

export type RunPowerQueryInput = {
  query: string;
  startTime?: string;
  endTime?: string;
  priority?: Priority;
};

export type RunPowerQueryOutput = {
  columns: string[];
  rows: string[][];
  truncatedRowCount: number;
  query: string;
  windowLabel: string;
  cpuUsage?: number;
};

export interface RunPowerQuery {
  execute(input: RunPowerQueryInput): Promise<RunPowerQueryOutput>;
}
