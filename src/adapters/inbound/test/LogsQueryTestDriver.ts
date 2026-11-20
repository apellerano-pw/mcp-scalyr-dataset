import type {
  CountLogs,
  CountLogsInput,
  CountLogsOutput,
} from '../../../application/ports/inbound/CountLogs.js';
import type {
  ListLogFacets,
  ListLogFacetsInput,
  ListLogFacetsOutput,
} from '../../../application/ports/inbound/ListLogFacets.js';
import type {
  RunPowerQuery,
  RunPowerQueryInput,
  RunPowerQueryOutput,
} from '../../../application/ports/inbound/RunPowerQuery.js';
import type {
  SearchLogs,
  SearchLogsInput,
  SearchLogsOutput,
} from '../../../application/ports/inbound/SearchLogs.js';

/**
 * Driving adapter that shares the same inbound ports as the MCP tool handlers.
 */
export class LogsQueryTestDriver {
  constructor(
    private readonly searchLogs: SearchLogs,
    private readonly countLogs: CountLogs,
    private readonly listLogFacets: ListLogFacets,
    private readonly runPowerQuery: RunPowerQuery,
  ) {}

  search(input: SearchLogsInput): Promise<SearchLogsOutput> {
    return this.searchLogs.execute(input);
  }

  count(input: CountLogsInput): Promise<CountLogsOutput> {
    return this.countLogs.execute(input);
  }

  facets(input: ListLogFacetsInput): Promise<ListLogFacetsOutput> {
    return this.listLogFacets.execute(input);
  }

  powerQuery(input: RunPowerQueryInput): Promise<RunPowerQueryOutput> {
    return this.runPowerQuery.execute(input);
  }
}
