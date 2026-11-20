import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DomainError } from '../src/domain/errors.js';
import { createLogEvent, timestampNsToIso } from '../src/domain/LogEvent.js';
import { OutputLimits } from '../src/domain/OutputLimits.js';
import {
  assertAbsoluteWindowForContinuation,
  createQueryWindow,
  isRelativeTime,
  resolveWindow,
} from '../src/domain/QueryWindow.js';

describe('OutputLimits', () => {
  describe('when reading named caps', () => {
    it('should expose HARD_MAX_EVENTS 50 and DEFAULT_MAX_EVENTS 25', () => {
      // Given / When / Then
      assert.equal(OutputLimits.HARD_MAX_EVENTS, 50);
      assert.equal(OutputLimits.DEFAULT_MAX_EVENTS, 25);
    });
  });
});

describe('QueryWindow', () => {
  describe('when defaults are omitted', () => {
    it('should use 15m → 0h', () => {
      // Given / When
      const window = createQueryWindow();

      // Then
      assert.equal(window.startTime, '15m');
      assert.equal(window.endTime, '0h');
    });
  });

  describe('when continuation token is used with relative times', () => {
    it('should throw INVALID domain error', () => {
      // Given
      const window = createQueryWindow({
        startTime: '15m',
        endTime: '0h',
      });

      // When / Then
      assert.equal(isRelativeTime('15m'), true);
      assert.throws(
        () => assertAbsoluteWindowForContinuation(window),
        (error: unknown) =>
          error instanceof DomainError &&
          /continuation_token requires absolute/.test(error.message),
      );
    });
  });

  describe('when absolute timestamps are provided', () => {
    it('should allow continuation', () => {
      // Given
      const window = createQueryWindow({
        startTime: '2024-01-01T00:00:00.000Z',
        endTime: '2024-01-01T01:00:00.000Z',
      });

      // When / Then
      assert.doesNotThrow(() => assertAbsoluteWindowForContinuation(window));
    });
  });

  describe('when resolveWindow snapshots relative times', () => {
    it('should emit epoch-ms digit strings from nowMs', () => {
      // Given
      const nowMs = 1_700_000_000_000;
      const window = createQueryWindow({
        startTime: '15m',
        endTime: '0h',
      });

      // When
      const resolved = resolveWindow(window, nowMs);

      // Then
      assert.equal(resolved.startTime, String(nowMs - 15 * 60_000));
      assert.equal(resolved.endTime, String(nowMs));
    });
  });
});

describe('LogEvent timestamps', () => {
  describe('when timestampNs is 1393009097459537089', () => {
    it('should convert via BigInt to a stable ISO string', () => {
      // Given
      const timestampNs = '1393009097459537089';
      const expected = new Date(
        Number(BigInt(timestampNs) / 1_000_000n),
      ).toISOString();

      // When
      const event = createLogEvent({
        timestampNs,
        severityCode: 3,
        message: 'sample',
      });

      // Then
      assert.equal(event.timestampIso, expected);
      assert.equal(timestampNsToIso(timestampNs), expected);
    });
  });

  describe('when timestampNs is not numeric', () => {
    it('should return a truncated raw string', () => {
      // Given
      const raw = 'not-a-timestamp-value-xxxxxxxx';

      // When
      const iso = timestampNsToIso(raw);

      // Then
      assert.equal(iso, raw.slice(0, 32));
    });
  });
});
