import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApplicationError } from '../src/application/errors.js';
import { createInMemoryRuntime } from '../src/composition/createRuntime.js';
import { OutputLimits } from '../src/domain/OutputLimits.js';

describe('Search Logs', () => {
  describe('when seeded error events exist', () => {
    it('should return matching events via the test driver without calling fetch', async () => {
      // Given
      const { adapter, driver } = createInMemoryRuntime();
      const originalFetch = globalThis.fetch;
      let fetchCalls = 0;
      globalThis.fetch = (async () => {
        fetchCalls += 1;
        throw new Error('fetch should not be called');
      }) as typeof fetch;

      adapter.seedEvents([
        {
          message: 'disk full',
          severityCode: 5,
          serverHost: 'db-1',
          logfile: 'postgres.log',
        },
        {
          message: 'ok',
          severityCode: 3,
          serverHost: 'web-1',
          logfile: 'app.log',
        },
      ]);

      try {
        // When
        const result = await driver.search({ filter: 'disk' });

        // Then
        assert.equal(result.events.length, 1);
        assert.equal(result.events[0]?.message, 'disk full');
        assert.equal(fetchCalls, 0);
        assert.equal(adapter.getFetchCallCount(), 0);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  describe('when the memory store is empty', () => {
    it('should return an empty page (not an error)', async () => {
      // Given
      const { driver } = createInMemoryRuntime();

      // When
      const result = await driver.search({ filter: 'severity >= 0' });

      // Then
      assert.deepEqual(result.events, []);
      assert.equal(result.continuationToken, undefined);
      assert.equal(result.hasMore, false);
    });
  });

  describe('when maxCount exceeds the hard cap', () => {
    it('should clamp the port query to HARD_MAX_EVENTS', async () => {
      // Given
      const { adapter, ports } = createInMemoryRuntime();
      const events = Array.from({ length: 60 }, (_, index) => ({
        message: `event-${index}`,
        severityCode: 3,
      }));
      adapter.seedEvents(events);

      let observedMaxCount = 0;
      const originalSearch = adapter.search.bind(adapter);
      adapter.search = async (query) => {
        observedMaxCount = query.maxCount;
        return originalSearch(query);
      };

      // When
      const result = await ports.searchLogs.execute({
        filter: 'event-',
        maxCount: 100,
      });

      // Then
      assert.equal(observedMaxCount, OutputLimits.HARD_MAX_EVENTS);
      assert.ok(result.events.length <= OutputLimits.HARD_MAX_EVENTS);
    });
  });

  describe('when start_time is relative 15m with fixed nowMs', () => {
    it('should snapshot the port window to epoch-ms digits', async () => {
      // Given
      const { adapter, ports } = createInMemoryRuntime();
      adapter.seedEvents([{ message: 'tick', severityCode: 3 }]);
      const nowMs = 1_700_000_000_000;
      let observedStart = '';
      let observedEnd = '';
      const originalSearch = adapter.search.bind(adapter);
      adapter.search = async (query) => {
        observedStart = query.window.startTime;
        observedEnd = query.window.endTime;
        return originalSearch(query);
      };

      // When
      const result = await ports.searchLogs.execute({
        filter: 'tick',
        startTime: '15m',
        endTime: '0h',
        nowMs,
      });

      // Then
      assert.equal(observedStart, String(nowMs - 15 * 60_000));
      assert.equal(observedEnd, String(nowMs));
      assert.equal(result.startTime, observedStart);
      assert.equal(result.endTime, observedEnd);
      assert.match(result.startTime, /^\d+$/);
      assert.match(result.endTime, /^\d+$/);
    });
  });

  describe('when filter exceeds MAX_FILTER_CHARS', () => {
    it('should return INVALID without calling the port', async () => {
      // Given
      const { adapter, ports } = createInMemoryRuntime();
      let searchCalls = 0;
      const originalSearch = adapter.search.bind(adapter);
      adapter.search = async (query) => {
        searchCalls += 1;
        return originalSearch(query);
      };
      const filter = 'a'.repeat(OutputLimits.MAX_FILTER_CHARS + 1);

      // When / Then
      await assert.rejects(
        () => ports.searchLogs.execute({ filter }),
        (error: unknown) =>
          error instanceof ApplicationError &&
          error.code === 'INVALID' &&
          /1000/.test(error.message),
      );
      assert.equal(searchCalls, 0);
    });
  });
});
