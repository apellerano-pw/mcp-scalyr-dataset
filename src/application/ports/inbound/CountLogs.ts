import type { Priority } from '../../../domain/OutputLimits.js';

export type CountLogsInput = {
  filter: string;
  startTime?: string;
  endTime?: string;
  priority?: Priority;
};

export type CountLogsOutput = {
  count: number;
  filter: string;
  windowLabel: string;
  cpuUsage?: number;
};

export interface CountLogs {
  execute(input: CountLogsInput): Promise<CountLogsOutput>;
}
