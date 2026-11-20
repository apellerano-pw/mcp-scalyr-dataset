import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInMemoryRuntime } from '../src/composition/createRuntime.js';

describe('Count Logs', () => {
  describe('when events match the filter', () => {
    it('should return count key lines without message bodies', async () => {
      // Given
      const { adapter, handlers } = createInMemoryRuntime();
      adapter.seedEvents([
        { message: 'a', severityCode: 5 },
        { message: 'b', severityCode: 5 },
        { message: 'c', severityCode: 3 },
      ]);

      // When
      const response = await handlers.count_logs({ filter: 'severity=error' });

      // Then
      assert.equal(response.isError, undefined);
      const text = response.content[0]?.text ?? '';
      assert.match(text, /count: 2/);
      assert.doesNotMatch(text, /\ba\b|\bb\b|\bc\b/);
    });
  });
});
