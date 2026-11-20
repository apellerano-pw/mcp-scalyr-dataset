import {
  OutputLimits,
  type Priority,
} from '../../domain/OutputLimits.js';
import {
  createQueryWindow,
  formatWindowLabel,
} from '../../domain/QueryWindow.js';
import { requireFilter } from '../requireFilter.js';
import type {
  CountLogs,
  CountLogsInput,
  CountLogsOutput,
} from '../ports/inbound/CountLogs.js';
import type { DatasetLogPort } from '../ports/outbound/DatasetLogPort.js';

export class CountLogsUseCase implements CountLogs {
  constructor(private readonly dataset: DatasetLogPort) {}

  async execute(input: CountLogsInput): Promise<CountLogsOutput> {
    const filter = requireFilter(input.filter);
    const window = createQueryWindow({
      startTime: input.startTime,
      endTime: input.endTime,
    });
    const priority: Priority =
      input.priority === 'high' ? 'high' : OutputLimits.DEFAULT_PRIORITY;

    const page = await this.dataset.count({ filter, window, priority });
    return {
      count: page.count,
      filter,
      windowLabel: formatWindowLabel(window),
      cpuUsage: page.cpuUsage,
    };
  }
}
