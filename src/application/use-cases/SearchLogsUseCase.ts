import { DomainError } from '../../domain/errors.js';
import {
  OutputLimits,
  clampMaxEvents,
  type PageMode,
  type Priority,
} from '../../domain/OutputLimits.js';
import {
  assertAbsoluteWindowForContinuation,
  createQueryWindow,
  formatWindowLabel,
  resolveWindow,
} from '../../domain/QueryWindow.js';
import { ApplicationError } from '../errors.js';
import { requireFilter } from '../requireFilter.js';
import type {
  SearchLogs,
  SearchLogsInput,
  SearchLogsOutput,
} from '../ports/inbound/SearchLogs.js';
import type { DatasetLogPort } from '../ports/outbound/DatasetLogPort.js';

export class SearchLogsUseCase implements SearchLogs {
  constructor(private readonly dataset: DatasetLogPort) {}

  async execute(input: SearchLogsInput): Promise<SearchLogsOutput> {
    try {
      const filter = requireFilter(input.filter);
      const rawWindow = createQueryWindow({
        startTime: input.startTime,
        endTime: input.endTime,
      });
      if (input.continuationToken) {
        assertAbsoluteWindowForContinuation(rawWindow);
      }
      const window = resolveWindow(rawWindow, input.nowMs);

      const maxCount = clampMaxEvents(input.maxCount);
      const pageMode: PageMode = input.pageMode === 'head' ? 'head' : 'tail';
      const priority: Priority =
        input.priority === 'high' ? 'high' : OutputLimits.DEFAULT_PRIORITY;
      const columns =
        input.columns && input.columns.length > 0
          ? input.columns
          : [...OutputLimits.DEFAULT_COLUMNS];

      const page = await this.dataset.search({
        filter,
        window,
        maxCount,
        pageMode,
        columns,
        priority,
        continuationToken: input.continuationToken,
      });

      const hasMore =
        Boolean(page.continuationToken) && page.events.length === maxCount;

      return {
        events: page.events,
        continuationToken: page.continuationToken,
        cpuUsage: page.cpuUsage,
        filter,
        windowLabel: formatWindowLabel(window),
        startTime: window.startTime,
        endTime: window.endTime,
        pageMode,
        maxCount,
        hasMore,
      };
    } catch (error) {
      if (error instanceof ApplicationError) throw error;
      if (error instanceof DomainError) {
        throw new ApplicationError(error.message, 'INVALID');
      }
      throw error;
    }
  }
}
