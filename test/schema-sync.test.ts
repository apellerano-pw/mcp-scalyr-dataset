import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ALL_TOOLS,
  countLogsSchema,
  countLogsTool,
  listLogFacetsSchema,
  listLogFacetsTool,
  powerQuerySchema,
  powerQueryTool,
  searchLogsSchema,
  searchLogsTool,
} from '../src/tools/dataset.js';

type JsonSchema = {
  required?: string[];
  properties?: Record<string, { enum?: string[] }>;
};

function zodRequiredKeys(schema: {
  shape: Record<string, { safeParse: (v: unknown) => { success: boolean } }>;
}): string[] {
  return Object.entries(schema.shape)
    .filter(([, field]) => !field.safeParse(undefined).success)
    .map(([key]) => key);
}

function assertSchemaSync(
  toolName: string,
  tool: { inputSchema: JsonSchema },
  zodSchema: {
    shape: Record<string, { safeParse: (v: unknown) => { success: boolean } }>;
  },
  enumFields: Record<string, string[]>,
): void {
  const jsonRequired = [...(tool.inputSchema.required ?? [])].sort();
  const zodRequired = zodRequiredKeys(zodSchema).sort();
  assert.deepEqual(
    jsonRequired,
    zodRequired,
    `${toolName} required keys drifted`,
  );

  for (const [field, expected] of Object.entries(enumFields)) {
    const actual = tool.inputSchema.properties?.[field]?.enum;
    assert.deepEqual(actual, expected, `${toolName}.${field} enum drifted`);
  }
}

describe('Schema sync', () => {
  describe('when comparing Zod schemas to tool inputSchema', () => {
    it('should keep required keys and enums aligned for all four tools', () => {
      // Given / When / Then
      assert.deepEqual(
        ALL_TOOLS.map((tool) => tool.name).sort(),
        [
          'count_logs',
          'list_log_facets',
          'power_query',
          'search_logs',
        ].sort(),
      );

      assertSchemaSync('search_logs', searchLogsTool, searchLogsSchema, {
        page_mode: ['head', 'tail'],
        priority: ['low', 'high'],
      });
      assertSchemaSync('count_logs', countLogsTool, countLogsSchema, {
        priority: ['low', 'high'],
      });
      assertSchemaSync(
        'list_log_facets',
        listLogFacetsTool,
        listLogFacetsSchema,
        {
          priority: ['low', 'high'],
        },
      );
      assertSchemaSync('power_query', powerQueryTool, powerQuerySchema, {
        priority: ['low', 'high'],
      });
    });
  });
});
