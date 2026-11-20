import {
  OutputLimits,
  type Priority,
} from '../../domain/OutputLimits.js';
import {
  createQueryWindow,
  formatWindowLabel,
} from '../../domain/QueryWindow.js';
import { requirePowerQuery } from '../requirePowerQuery.js';
import type {
  RunPowerQuery,
  RunPowerQueryInput,
  RunPowerQueryOutput,
} from '../ports/inbound/RunPowerQuery.js';
import type { DatasetLogPort } from '../ports/outbound/DatasetLogPort.js';

export class RunPowerQueryUseCase implements RunPowerQuery {
  constructor(private readonly dataset: DatasetLogPort) {}

  async execute(input: RunPowerQueryInput): Promise<RunPowerQueryOutput> {
    const query = requirePowerQuery(input.query);

    const window = createQueryWindow({
      startTime: input.startTime,
      endTime: input.endTime,
    });
    const priority: Priority =
      input.priority === 'high' ? 'high' : OutputLimits.DEFAULT_PRIORITY;

    const page = await this.dataset.powerQuery({ query, window, priority });
    const rowCap = OutputLimits.DEFAULT_POWERQUERY_ROWS;
    const rows = page.rows.slice(0, rowCap);
    const truncatedRowCount = Math.max(0, page.rows.length - rows.length);

    return {
      columns: page.columns,
      rows,
      truncatedRowCount,
      query,
      windowLabel: formatWindowLabel(window),
      cpuUsage: page.cpuUsage,
    };
  }
}
