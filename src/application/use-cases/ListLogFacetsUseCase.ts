import {
  OutputLimits,
  clampFacetValues,
  type Priority,
} from '../../domain/OutputLimits.js';
import {
  createQueryWindow,
  formatWindowLabel,
} from '../../domain/QueryWindow.js';
import { ApplicationError } from '../errors.js';
import { requireFilter } from '../requireFilter.js';
import type {
  ListLogFacets,
  ListLogFacetsInput,
  ListLogFacetsOutput,
} from '../ports/inbound/ListLogFacets.js';
import type { DatasetLogPort } from '../ports/outbound/DatasetLogPort.js';

export class ListLogFacetsUseCase implements ListLogFacets {
  constructor(private readonly dataset: DatasetLogPort) {}

  async execute(input: ListLogFacetsInput): Promise<ListLogFacetsOutput> {
    const filter = requireFilter(input.filter);
    const field = input.field.trim();
    if (!field) {
      throw new ApplicationError('field is required', 'INVALID');
    }

    const window = createQueryWindow({
      startTime: input.startTime,
      endTime: input.endTime,
    });
    const priority: Priority =
      input.priority === 'high' ? 'high' : OutputLimits.DEFAULT_PRIORITY;
    const maxValues = clampFacetValues(input.maxValues);

    const page = await this.dataset.facets({
      filter,
      field,
      window,
      maxValues,
      priority,
    });

    return {
      field,
      values: page.values.slice(0, maxValues),
      matchCount: page.matchCount,
      filter,
      windowLabel: formatWindowLabel(window),
      cpuUsage: page.cpuUsage,
    };
  }
}
