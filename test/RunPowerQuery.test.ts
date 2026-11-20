import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInMemoryRuntime } from '../src/composition/createRuntime.js';
import { OutputLimits } from '../src/domain/OutputLimits.js';

describe('Power Query', () => {
  describe('when the query has no allowed pipe stage', () => {
    it('should return isError and never call fetch', async () => {
      // Given
      const { handlers } = createInMemoryRuntime();
      const originalFetch = globalThis.fetch;
      let fetchCalls = 0;
      globalThis.fetch = (async () => {
        fetchCalls += 1;
        throw new Error('fetch should not be called');
      }) as typeof fetch;

      try {
        // When
        const response = await handlers.power_query({
          query: 'severity = error',
        });

        // Then
        assert.equal(response.isError, true);
        assert.match(response.content[0]?.text ?? '', /pipe stage/i);
        assert.equal(fetchCalls, 0);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  describe('when the query is columns-only after a pipe', () => {
    it('should return INVALID and keep fetch call count at 0', async () => {
      // Given
      const { adapter, handlers } = createInMemoryRuntime();

      // When
      const response = await handlers.power_query({
        query: 'severity>=5 | columns message',
      });

      // Then
      assert.equal(response.isError, true);
      assert.match(response.content[0]?.text ?? '', /INVALID/);
      assert.equal(adapter.getFetchCallCount(), 0);
    });
  });

  describe('when the query uses filter, let, join, or timebucket', () => {
    it('should succeed for each allowed transforming pipe', async () => {
      // Given
      const { handlers } = createInMemoryRuntime();
      const queries = [
        'severity>=5 | filter message contains "timeout"',
        'status=* | let code=toNumber(status)',
        'source="access" | join kind=inner (source="errors") on ip',
        'severity>=3 | timebucket 5m',
        'severity>=3 | group count() by timebucket(timestamp, 5m)',
      ];

      for (const query of queries) {
        // When
        const response = await handlers.power_query({ query });

        // Then
        assert.equal(response.isError, undefined, query);
        assert.match(response.content[0]?.text ?? '', /query:/, query);
      }
    });
  });

  describe('when the query uses group count()', () => {
    it('should succeed in-memory', async () => {
      // Given
      const { adapter, handlers } = createInMemoryRuntime();
      adapter.seedPowerQuery({
        queryIncludes: 'group count()',
        columns: ['status', 'count'],
        rows: [
          ['500', '3'],
          ['502', '1'],
        ],
      });

      // When
      const response = await handlers.power_query({
        query: 'status>=500 | group count() by status',
      });

      // Then
      assert.equal(response.isError, undefined);
      const text = response.content[0]?.text ?? '';
      assert.match(text, /status \| count/);
      assert.match(text, /500 \| 3/);
    });
  });

  describe('when search returns three events with defaults', () => {
    it('should include fence, pipe header, and three rows', async () => {
      // Given
      const { adapter, handlers } = createInMemoryRuntime();
      adapter.seedEvents([
        {
          message: 'one',
          severityCode: 5,
          serverHost: 'h1',
          logfile: 'a.log',
          timestampNs: String(1_700_000_000_000_000_001n),
        },
        {
          message: 'two',
          severityCode: 5,
          serverHost: 'h2',
          logfile: 'b.log',
          timestampNs: String(1_700_000_000_000_000_002n),
        },
        {
          message: 'three',
          severityCode: 5,
          serverHost: 'h3',
          logfile: 'c.log',
          timestampNs: String(1_700_000_000_000_000_003n),
        },
      ]);

      // When
      const response = await handlers.search_logs({ filter: 'severity=error' });

      // Then
      const text = response.content[0]?.text ?? '';
      assert.match(text, /untrusted-log-data/);
      assert.match(text, /timestamp \| severity \| serverHost \| logfile \| message/);
      assert.match(text, /one/);
      assert.match(text, /two/);
      assert.match(text, /three/);
      assert.match(text, /T\d{2}:\d{2}:\d{2}/);
    });
  });

  describe('when max_count is 100', () => {
    it('should request at most HARD_MAX_EVENTS', async () => {
      // Given
      const { adapter, handlers } = createInMemoryRuntime();
      adapter.seedEvents(
        Array.from({ length: 60 }, (_, index) => ({
          message: `m-${index}`,
        })),
      );
      let observed = 0;
      const original = adapter.search.bind(adapter);
      adapter.search = async (query) => {
        observed = query.maxCount;
        return original(query);
      };

      // When
      await handlers.search_logs({ filter: 'm-', max_count: 100 });

      // Then
      assert.equal(observed, OutputLimits.HARD_MAX_EVENTS);
    });
  });

  describe('when zero matches', () => {
    it('should return No matching events.', async () => {
      // Given
      const { handlers } = createInMemoryRuntime();

      // When
      const response = await handlers.search_logs({ filter: 'nope-xyz' });

      // Then
      assert.equal(response.content[0]?.text, 'No matching events.');
    });
  });

  describe('when a continuation token is present on a full page', () => {
    it('should include continuation_token and not auto-fetch page 2', async () => {
      // Given
      const { adapter, handlers } = createInMemoryRuntime();
      adapter.seedEvents(
        Array.from({ length: 30 }, (_, index) => ({
          message: `event-${index}`,
        })),
      );
      let searchCalls = 0;
      const original = adapter.search.bind(adapter);
      adapter.search = async (query) => {
        searchCalls += 1;
        return original(query);
      };

      // When
      const response = await handlers.search_logs({
        filter: 'event-',
        max_count: 25,
      });

      // Then
      const text = response.content[0]?.text ?? '';
      assert.match(text, /more: yes/);
      assert.match(text, /continuation_token: memory-page-2/);
      assert.equal(searchCalls, 1);
    });
  });
});
