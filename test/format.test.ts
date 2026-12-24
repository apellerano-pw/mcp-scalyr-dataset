import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SearchLogsOutput } from '../src/application/ports/inbound/SearchLogs.js';
import { createLogEvent } from '../src/domain/LogEvent.js';
import { OutputLimits } from '../src/domain/OutputLimits.js';
import {
  escapeTableCell,
  formatCount,
  formatFacets,
  formatPowerQuery,
  formatSearch,
  redactSecrets,
  truncateMessage,
} from '../src/tools/format.js';

function searchOutput(
  partial: Partial<SearchLogsOutput> & Pick<SearchLogsOutput, 'events'>,
): SearchLogsOutput {
  return {
    filter: partial.filter ?? 'severity >= 5',
    windowLabel: partial.windowLabel ?? '15m → 0h',
    startTime: partial.startTime ?? '1000',
    endTime: partial.endTime ?? '2000',
    pageMode: partial.pageMode ?? 'tail',
    maxCount: partial.maxCount ?? OutputLimits.DEFAULT_MAX_EVENTS,
    hasMore: partial.hasMore ?? false,
    continuationToken: partial.continuationToken,
    cpuUsage: partial.cpuUsage,
    events: partial.events,
  };
}

describe('formatSearch', () => {
  describe('when a message contains password=hunter2', () => {
    it('should redact the secret and keep the fence', () => {
      // Given
      const output = searchOutput({
        events: [
          createLogEvent({
            timestampNs: String(1_700_000_000_000_000_000n),
            severityCode: 5,
            message: 'login failed password=hunter2',
            serverHost: 'web-1',
            logfile: '/var/log/app.log',
          }),
        ],
        cpuUsage: 12,
      });

      // When
      const text = formatSearch(output);

      // Then
      assert.match(text, /untrusted-log-data/);
      assert.match(text, /\[REDACTED\]/);
      assert.doesNotMatch(text, /hunter2/);
      assert.match(text, /cpu_ms: 12/);
      assert.doesNotMatch(text, /cpu_ms: 12000/);
    });
  });

  describe('when formatting 25 events with 400-char messages', () => {
    it('should stay under the 12000 character budget with fences', () => {
      // Given
      const message = 'x'.repeat(OutputLimits.DEFAULT_MESSAGE_CHARS);
      const events = Array.from({ length: 25 }, (_, index) =>
        createLogEvent({
          timestampNs: String(1_700_000_000_000_000_000n + BigInt(index)),
          severityCode: 3,
          message,
          serverHost: 'host',
          logfile: 'app.log',
        }),
      );

      // When
      const text = formatSearch(
        searchOutput({
          events,
          maxCount: 25,
        }),
      );

      // Then
      assert.ok(text.length <= OutputLimits.MAX_OUTPUT_CHARS);
      assert.match(text, /untrusted-log-data/);
      assert.match(text, /end-untrusted-log-data/);
    });
  });

  describe('when a message exceeds the default char budget', () => {
    it('should include a truncation marker and default columns only', () => {
      // Given
      const longMessage = 'y'.repeat(500);
      const output = searchOutput({
        events: [
          createLogEvent({
            timestampNs: String(1_700_000_000_000_000_000n),
            severityCode: 4,
            message: longMessage,
            serverHost: 'api',
            logfile: 'api.log',
            attributes: { sessions: 'should-not-appear' },
          }),
        ],
      });

      // When
      const text = formatSearch(output);
      const truncated = truncateMessage(longMessage);

      // Then
      assert.match(text, /…\(truncated, 500 chars\)/);
      assert.equal(truncated.includes('…(truncated, 500 chars)'), true);
      assert.doesNotMatch(text, /should-not-appear/);
      assert.match(text, /timestamp \| severity \| serverHost \| logfile \| message/);
    });
  });

  describe('when there are zero events', () => {
    it('should return No matching events.', () => {
      // Given / When
      const text = formatSearch(searchOutput({ events: [] }));

      // Then
      assert.equal(text, 'No matching events.');
    });
  });

  describe('when a full page has a continuation token', () => {
    it('should print more: yes and the token', () => {
      // Given
      const events = Array.from({ length: 25 }, (_, index) =>
        createLogEvent({
          timestampNs: String(1_700_000_000_000_000_000n + BigInt(index)),
          severityCode: 3,
          message: `m-${index}`,
        }),
      );

      // When
      const text = formatSearch(
        searchOutput({
          events,
          maxCount: 25,
          hasMore: true,
          continuationToken: 'tok-next',
          startTime: '111',
          endTime: '222',
        }),
      );

      // Then
      assert.match(text, /more: yes/);
      assert.match(text, /continuation_token: tok-next/);
      assert.match(text, /window: 111 → 222/);
      assert.match(text, /page_mode: tail/);
    });
  });

  describe('when a short page has a leftover token', () => {
    it('should print more: no and omit the token', () => {
      // Given
      const text = formatSearch(
        searchOutput({
          events: [
            createLogEvent({
              timestampNs: String(1_700_000_000_000_000_000n),
              severityCode: 3,
              message: 'only-one',
            }),
          ],
          maxCount: 25,
          hasMore: false,
          continuationToken: 'leftover-token',
        }),
      );

      // Then
      assert.match(text, /more: no/);
      assert.doesNotMatch(text, /continuation_token/);
      assert.doesNotMatch(text, /leftover-token/);
    });
  });

  describe('when a message contains pipe and newline', () => {
    it('should escape the cell into one table row', () => {
      // Given
      const text = formatSearch(
        searchOutput({
          events: [
            createLogEvent({
              timestampNs: String(1_700_000_000_000_000_000n),
              severityCode: 3,
              message: 'a|b\nc',
              serverHost: 'h',
              logfile: 'f.log',
            }),
          ],
        }),
      );

      // Then
      assert.match(text, /a\\\|b c/);
      assert.equal(escapeTableCell('a|b\nc'), 'a\\|b c');
    });
  });

  describe('when JSON password or URI userinfo appears', () => {
    it('should redact named patterns', () => {
      // Given / When
      const json = redactSecrets('{"password":"hunter2"}');
      const uri = redactSecrets('https://user:secret@host/path');

      // Then
      assert.match(json, /\[REDACTED\]/);
      assert.doesNotMatch(json, /hunter2/);
      assert.match(uri, /\[REDACTED\]/);
      assert.doesNotMatch(uri, /secret/);
    });
  });
});

describe('formatCount', () => {
  describe('when count succeeds', () => {
    it('should emit count key lines without message bodies', () => {
      // Given / When
      const text = formatCount({
        count: 1842,
        filter: 'severity=error',
        windowLabel: '15m → 0h',
        cpuUsage: 2,
      });

      // Then
      assert.match(text, /count: 1842/);
      assert.match(text, /cpu_ms: 2/);
      assert.doesNotMatch(text, /message/);
    });
  });
});

describe('formatFacets', () => {
  it('keeps oversized results within budget including the notice and both fences', () => {
    const text = formatFacets({
      field: 'serverHost',
      values: [{ value: 'web-'.repeat(4000), count: 1 }],
      matchCount: 1,
      filter: 'severity >= 0',
      windowLabel: '15m → 0h',
    });

    assert.equal(text.length, OutputLimits.MAX_OUTPUT_CHARS);
    assert.match(text, /^untrusted-log-data:/);
    assert.match(text, /…\(truncated, \d+ chars\)\nend-untrusted-log-data$/);
  });

  describe('when facet values exist', () => {
    it('should render value | count lines and matches total', () => {
      // Given / When
      const text = formatFacets({
        field: 'serverHost',
        values: [
          { value: 'web-1', count: 10 },
          { value: 'web-2', count: 3 },
        ],
        matchCount: 13,
        filter: 'severity >= 0',
        windowLabel: '15m → 0h',
      });

      // Then
      assert.match(text, /matches: 13/);
      assert.match(text, /^untrusted-log-data:.*\n[\s\S]*\nend-untrusted-log-data$/);
      assert.match(text, /value \| count/);
      assert.match(text, /web-1 \| 10/);
    });
  });
});

describe('formatPowerQuery', () => {
  describe('when rows are returned', () => {
    it('should fence the table and redact secrets in cells', () => {
      // Given / When
      const text = formatPowerQuery({
        columns: ['host', 'count'],
        rows: [
          ['api', '3'],
          ['token=secretValue', '1'],
        ],
        truncatedRowCount: 0,
        query: 'severity >= 5 | group count()',
        windowLabel: '15m → 0h',
      });

      // Then
      assert.match(text, /untrusted-log-data/);
      assert.match(text, /\[REDACTED\]/);
      assert.equal(redactSecrets('Bearer abc.def').includes('abc.def'), false);
    });
  });
});
