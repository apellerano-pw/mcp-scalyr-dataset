import { z } from 'zod';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { ApplicationError } from '../application/errors.js';
import type { CountLogs } from '../application/ports/inbound/CountLogs.js';
import type { ListLogFacets } from '../application/ports/inbound/ListLogFacets.js';
import type { RunPowerQuery } from '../application/ports/inbound/RunPowerQuery.js';
import type { SearchLogs } from '../application/ports/inbound/SearchLogs.js';
import { OutputLimits } from '../domain/OutputLimits.js';
import {
  formatCount,
  formatFacets,
  formatPowerQuery,
  formatSearch,
} from './format.js';

export type ToolResponse = {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
};

export type DatasetToolPorts = {
  searchLogs: SearchLogs;
  countLogs: CountLogs;
  listLogFacets: ListLogFacets;
  runPowerQuery: RunPowerQuery;
};

const READ_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

const prioritySchema = z.enum(['low', 'high']).optional();
const pageModeSchema = z.enum(['head', 'tail']).optional();

export const searchLogsSchema = z.object({
  filter: z
    .string()
    .describe(
      'DataSet query language filter (required). Use a field clause such as severity >= 5 or serverHost contains "api". Prefer tight filters after count_logs / list_log_facets.',
    ),
  start_time: z
    .string()
    .optional()
    .describe(`Start time (default ${OutputLimits.DEFAULT_START_TIME})`),
  end_time: z
    .string()
    .optional()
    .describe(`End time (default ${OutputLimits.DEFAULT_END_TIME})`),
  max_count: z
    .number()
    .int()
    .positive()
    .optional()
    .describe(
      `Max events (default ${OutputLimits.DEFAULT_MAX_EVENTS}, hard max ${OutputLimits.HARD_MAX_EVENTS}; values above the hard max are clamped)`,
    ),
  page_mode: pageModeSchema.describe('head or tail (default tail)'),
  columns: z
    .string()
    .optional()
    .describe(
      'Comma-separated columns (default timestamp,severity,serverHost,logfile,message)',
    ),
  continuation_token: z
    .string()
    .optional()
    .describe(
      'Opaque token from a previous page. Requires absolute start_time/end_time.',
    ),
  priority: prioritySchema.describe('low (default) or high'),
});

export const countLogsSchema = z.object({
  filter: z.string().describe('DataSet filter (required non-empty)'),
  start_time: z.string().optional(),
  end_time: z.string().optional(),
  priority: prioritySchema,
});

export const listLogFacetsSchema = z.object({
  filter: z.string().describe('DataSet filter (required non-empty)'),
  field: z.string().describe('Field to facet (e.g. serverHost, logfile)'),
  start_time: z.string().optional(),
  end_time: z.string().optional(),
  max_values: z
    .number()
    .int()
    .positive()
    .optional()
    .describe(
      `Max facet values (default ${OutputLimits.DEFAULT_FACET_VALUES}, hard max ${OutputLimits.HARD_MAX_FACET_VALUES}; values above the hard max are clamped)`,
    ),
  priority: prioritySchema,
});

export const powerQuerySchema = z.object({
  query: z
    .string()
    .max(OutputLimits.HARD_MAX_POWERQUERY_QUERY_CHARS)
    .describe(
      'PowerQuery with a pipe stage (| group, | sort, | count(, | filter, | let, | join, or | timebucket). | columns alone is rejected.',
    ),
  start_time: z.string().optional(),
  end_time: z.string().optional(),
  priority: prioritySchema,
});

export const searchLogsTool: Tool = {
  name: 'search_logs',
  description:
    'Return a small page of matching DataSet/Scalyr log events as a compact fenced pipe table. Prefer count_logs or list_log_facets first, then a tight filter. One page per call; use continuation_token for the next page (never auto-paginated).',
  inputSchema: {
    type: 'object',
    properties: {
      filter: {
        type: 'string',
        description:
          'DataSet query language filter (required). Use a field clause such as severity >= 5 or serverHost contains "api". Prefer tight filters after count_logs / list_log_facets.',
      },
      start_time: {
        type: 'string',
        description: `Start time (default ${OutputLimits.DEFAULT_START_TIME})`,
      },
      end_time: {
        type: 'string',
        description: `End time (default ${OutputLimits.DEFAULT_END_TIME})`,
      },
      max_count: {
        type: 'number',
        description: `Max events (default ${OutputLimits.DEFAULT_MAX_EVENTS}, hard max ${OutputLimits.HARD_MAX_EVENTS})`,
      },
      page_mode: {
        type: 'string',
        enum: ['head', 'tail'],
        description: 'head or tail (default tail)',
      },
      columns: {
        type: 'string',
        description:
          'Comma-separated columns (default timestamp,severity,serverHost,logfile,message)',
      },
      continuation_token: {
        type: 'string',
        description:
          'Opaque token from a previous page. Requires absolute start_time/end_time.',
      },
      priority: {
        type: 'string',
        enum: ['low', 'high'],
        description: 'low (default) or high',
      },
    },
    required: ['filter'],
    additionalProperties: false,
  },
  annotations: READ_ANNOTATIONS,
};

export const countLogsTool: Tool = {
  name: 'count_logs',
  description:
    'Volume check before search_logs. Returns count/filter/window/cpu_ms only — no event bodies.',
  inputSchema: {
    type: 'object',
    properties: {
      filter: {
        type: 'string',
        description: 'DataSet filter (required non-empty)',
      },
      start_time: { type: 'string' },
      end_time: { type: 'string' },
      priority: { type: 'string', enum: ['low', 'high'] },
    },
    required: ['filter'],
    additionalProperties: false,
  },
  annotations: READ_ANNOTATIONS,
};

export const listLogFacetsTool: Tool = {
  name: 'list_log_facets',
  description:
    'Top values for one field (hosts, files, severity). Use before narrowing search_logs filters.',
  inputSchema: {
    type: 'object',
    properties: {
      filter: {
        type: 'string',
        description: 'DataSet filter (required non-empty)',
      },
      field: {
        type: 'string',
        description: 'Field to facet (e.g. serverHost, logfile)',
      },
      start_time: { type: 'string' },
      end_time: { type: 'string' },
      max_values: {
        type: 'number',
        description: `Max facet values (default ${OutputLimits.DEFAULT_FACET_VALUES}, hard max ${OutputLimits.HARD_MAX_FACET_VALUES})`,
      },
      priority: { type: 'string', enum: ['low', 'high'] },
    },
    required: ['filter', 'field'],
    additionalProperties: false,
  },
  annotations: READ_ANNOTATIONS,
};

export const powerQueryTool: Tool = {
  name: 'power_query',
  description:
    'Run a DataSet PowerQuery (group, sort, count, filter, let, join, timebucket). Not for dumping raw messages — use search_logs for that. | columns alone is rejected.',
  inputSchema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description:
          'PowerQuery with a pipe stage (| group, | sort, | count(, | filter, | let, | join, or | timebucket). | columns alone is rejected.',
      },
      start_time: { type: 'string' },
      end_time: { type: 'string' },
      priority: { type: 'string', enum: ['low', 'high'] },
    },
    required: ['query'],
    additionalProperties: false,
  },
  annotations: READ_ANNOTATIONS,
};

export const ALL_TOOLS: Tool[] = [
  searchLogsTool,
  countLogsTool,
  listLogFacetsTool,
  powerQueryTool,
];

function toolOk(text: string): ToolResponse {
  return { content: [{ type: 'text', text }] };
}

function toolErr(text: string): ToolResponse {
  return { content: [{ type: 'text', text }], isError: true };
}

function formatError(error: unknown): ToolResponse {
  if (error instanceof ApplicationError) {
    return toolErr(`${error.code}: ${error.message}`);
  }
  if (error instanceof z.ZodError) {
    const message = error.issues
      .map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`)
      .join('; ');
    return toolErr(`INVALID: ${message}`);
  }
  if (error instanceof Error) {
    return toolErr(error.message);
  }
  return toolErr('Unexpected error');
}

function parseColumns(raw?: string): string[] | undefined {
  if (!raw?.trim()) return undefined;
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

export function createDatasetHandlers(ports: DatasetToolPorts) {
  return {
    search_logs: async (args: unknown): Promise<ToolResponse> => {
      try {
        const parsed = searchLogsSchema.parse(args ?? {});
        const columns = parseColumns(parsed.columns);
        const output = await ports.searchLogs.execute({
          filter: parsed.filter,
          startTime: parsed.start_time,
          endTime: parsed.end_time,
          maxCount: parsed.max_count,
          pageMode: parsed.page_mode,
          columns,
          continuationToken: parsed.continuation_token,
          priority: parsed.priority,
        });
        return toolOk(
          formatSearch(output, columns ?? [...OutputLimits.DEFAULT_COLUMNS]),
        );
      } catch (error) {
        return formatError(error);
      }
    },

    count_logs: async (args: unknown): Promise<ToolResponse> => {
      try {
        const parsed = countLogsSchema.parse(args ?? {});
        const output = await ports.countLogs.execute({
          filter: parsed.filter,
          startTime: parsed.start_time,
          endTime: parsed.end_time,
          priority: parsed.priority,
        });
        return toolOk(formatCount(output));
      } catch (error) {
        return formatError(error);
      }
    },

    list_log_facets: async (args: unknown): Promise<ToolResponse> => {
      try {
        const parsed = listLogFacetsSchema.parse(args ?? {});
        const output = await ports.listLogFacets.execute({
          filter: parsed.filter,
          field: parsed.field,
          startTime: parsed.start_time,
          endTime: parsed.end_time,
          maxValues: parsed.max_values,
          priority: parsed.priority,
        });
        return toolOk(formatFacets(output));
      } catch (error) {
        return formatError(error);
      }
    },

    power_query: async (args: unknown): Promise<ToolResponse> => {
      try {
        const parsed = powerQuerySchema.parse(args ?? {});
        const output = await ports.runPowerQuery.execute({
          query: parsed.query,
          startTime: parsed.start_time,
          endTime: parsed.end_time,
          priority: parsed.priority,
        });
        return toolOk(formatPowerQuery(output));
      } catch (error) {
        return formatError(error);
      }
    },
  };
}

export type DatasetHandlers = ReturnType<typeof createDatasetHandlers>;
