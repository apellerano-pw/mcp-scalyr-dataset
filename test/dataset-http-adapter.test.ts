import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { ApplicationError } from '../src/application/errors.js';
import { DatasetHttpAdapter } from '../src/clients/dataset-client.js';
import {
  jsonResponse,
  mockFetch,
  restoreMockFetch,
  route,
  textResponse,
} from './helpers/mock-fetch.js';

afterEach(() => {
  restoreMockFetch();
});

describe('DataSet HTTP adapter', () => {
  it('rejects destinations other than the two regional HTTPS origins', () => {
    for (const baseUrl of [
      'https://example.org',
      'https://app.scalyr.com:8443',
      'https://app.scalyr.com/path',
      'https://app.eu.scalyr.com?query=1',
    ]) {
      assert.throws(
        () => new DatasetHttpAdapter({ baseUrl, token: 'test' }),
        /DATASET_BASE_URL/,
      );
    }
  });

  it('omits API status details and malformed JSON from errors', async () => {
    const adapter = new DatasetHttpAdapter({
      baseUrl: 'https://app.eu.scalyr.com/',
      token: 'test',
    });
    for (const response of [
      jsonResponse({ status: 'error: private-data' }),
      textResponse('private-data', 200),
    ]) {
      mockFetch([route('/api/numericQuery', () => response)]);
      await assert.rejects(
        adapter.count({
          filter: '*',
          window: { startTime: '15m', endTime: '0h' },
          priority: 'low',
        }),
        (error: unknown) => {
          assert.ok(error instanceof ApplicationError);
          assert.equal(error.code, 'UPSTREAM');
          assert.doesNotMatch(error.message, /private-data/);
          return true;
        },
      );
    }
  });

  describe('when search is called', () => {
    it('should send Bearer auth, omit token from body, and use queryType log', async () => {
      // Given
      let capturedAuth = '';
      let capturedBody: Record<string, unknown> = {};
      mockFetch([
        route('/api/query', async (_url, init) => {
          assert.equal(init?.redirect, 'error');
          capturedAuth = String(
            (init?.headers as Record<string, string>)?.Authorization ?? '',
          );
          capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<
            string,
            unknown
          >;
          return jsonResponse({
            status: 'success',
            matches: [
              {
                timestamp: '1700000000000000000',
                severity: 5,
                message: 'boom',
                session: 's1',
                attributes: { logfile: 'app.log' },
              },
            ],
            sessions: { s1: { serverHost: 'web-1' } },
            cpuUsage: 0.01,
          });
        }),
      ]);

      const adapter = new DatasetHttpAdapter({
        baseUrl: 'https://app.scalyr.com',
        token: 'secret-token',
      });

      // When
      const page = await adapter.search({
        filter: 'severity=error',
        window: { startTime: '15m', endTime: '0h' },
        maxCount: 25,
        pageMode: 'tail',
        columns: ['timestamp', 'message'],
        priority: 'low',
      });

      // Then
      assert.equal(capturedAuth, 'Bearer secret-token');
      assert.equal(capturedBody.token, undefined);
      assert.equal(capturedBody.queryType, 'log');
      assert.equal(page.events[0]?.serverHost, 'web-1');
      assert.equal(page.events[0]?.logfile, 'app.log');
      assert.doesNotMatch(JSON.stringify(page), /sessions/);
    });
  });

  describe('when upstream returns 401 with a bearer secret in the body', () => {
    it('should throw UPSTREAM_AUTH without leaking the secret', async () => {
      // Given
      mockFetch([
        route('/api/query', () =>
          textResponse('private-data Bearer leaked-secret-value', 401),
        ),
      ]);
      const adapter = new DatasetHttpAdapter({
        baseUrl: 'https://app.scalyr.com',
        token: 'secret-token',
      });

      // When / Then
      await assert.rejects(
        () =>
          adapter.search({
            filter: '*',
            window: { startTime: '15m', endTime: '0h' },
            maxCount: 10,
            pageMode: 'tail',
            columns: ['message'],
            priority: 'low',
          }),
        (error: unknown) => {
          assert.ok(error instanceof ApplicationError);
          assert.equal(error.code, 'UPSTREAM_AUTH');
          assert.doesNotMatch(error.message, /private-data|leaked-secret-value/);
          return true;
        },
      );
    });
  });

  describe('when upstream returns 429 with cpuUsageSecondsToWait', () => {
    it('should surface RATE_LIMIT with wait/narrow guidance after retry', async () => {
      // Given
      let calls = 0;
      mockFetch([
        route('/api/query', () => {
          calls += 1;
          return jsonResponse(
            {
              status: 'error',
              message: 'rate limited',
              rateLimit: { cpuUsageSecondsToWait: 2 },
            },
            429,
          );
        }),
      ]);
      const adapter = new DatasetHttpAdapter({
        baseUrl: 'https://app.scalyr.com',
        token: 'secret-token',
        sleepFn: async () => undefined,
      });

      // When / Then
      await assert.rejects(
        () =>
          adapter.search({
            filter: '*',
            window: { startTime: '15m', endTime: '0h' },
            maxCount: 10,
            pageMode: 'tail',
            columns: ['message'],
            priority: 'low',
          }),
        (error: unknown) => {
          assert.ok(error instanceof ApplicationError);
          assert.equal(error.code, 'RATE_LIMIT');
          assert.match(error.message, /Wait/i);
          assert.match(error.message, /narrow/i);
          assert.equal(calls, 2);
          return true;
        },
      );
    });
  });

  describe('when facets is called', () => {
    it('should POST queryType facet and maxCount (not maxCountValues)', async () => {
      // Given
      let capturedBody: Record<string, unknown> = {};
      mockFetch([
        route('/api/facetQuery', async (_url, init) => {
          capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<
            string,
            unknown
          >;
          return jsonResponse({
            status: 'success',
            values: [{ value: 'web-1', count: 4 }],
            matchCount: 4,
            cpuUsage: 2,
          });
        }),
      ]);
      const adapter = new DatasetHttpAdapter({
        baseUrl: 'https://app.scalyr.com',
        token: 'secret-token',
      });

      // When
      const page = await adapter.facets({
        filter: 'severity >= 5',
        field: 'serverHost',
        window: { startTime: '15m', endTime: '0h' },
        maxValues: 20,
        priority: 'low',
      });

      // Then
      assert.equal(capturedBody.queryType, 'facet');
      assert.equal(capturedBody.maxCount, 20);
      assert.equal(capturedBody.maxCountValues, undefined);
      assert.equal(capturedBody.field, 'serverHost');
      assert.equal(page.values[0]?.value, 'web-1');
      assert.equal(page.matchCount, 4);
    });
  });

  describe('when count is called', () => {
    it('should POST queryType numeric and function count', async () => {
      // Given
      let capturedBody: Record<string, unknown> = {};
      mockFetch([
        route('/api/numericQuery', async (_url, init) => {
          capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<
            string,
            unknown
          >;
          return jsonResponse({
            status: 'success',
            values: [42],
            cpuUsage: 1,
          });
        }),
      ]);
      const adapter = new DatasetHttpAdapter({
        baseUrl: 'https://app.scalyr.com',
        token: 'secret-token',
      });

      // When
      const page = await adapter.count({
        filter: 'severity >= 5',
        window: { startTime: '15m', endTime: '0h' },
        priority: 'low',
      });

      // Then
      assert.equal(capturedBody.queryType, 'numeric');
      assert.equal(capturedBody.function, 'count');
      assert.equal(page.count, 42);
    });
  });

  describe('when powerQuery returns columns[].name and special cells', () => {
    it('should map column names and NaN/+infinity/-infinity cells', async () => {
      // Given
      mockFetch([
        route('/api/powerQuery', () =>
          jsonResponse({
            status: 'success',
            columns: [{ name: 'status' }, { name: 'count' }],
            values: [
              ['500', { special: 'NaN' }],
              ['502', { special: '+infinity' }],
              [null, { special: '-infinity' }],
            ],
            cpuUsage: 3,
          }),
        ),
      ]);
      const adapter = new DatasetHttpAdapter({
        baseUrl: 'https://app.scalyr.com',
        token: 'secret-token',
      });

      // When
      const page = await adapter.powerQuery({
        query: 'status >= 500 | group count() by status',
        window: { startTime: '15m', endTime: '0h' },
        priority: 'low',
      });

      // Then
      assert.deepEqual(page.columns, ['status', 'count']);
      assert.deepEqual(page.rows, [
        ['500', 'NaN'],
        ['502', '+infinity'],
        ['', '-infinity'],
      ]);
    });
  });
});
