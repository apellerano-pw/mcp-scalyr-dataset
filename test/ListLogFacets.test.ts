import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInMemoryRuntime } from '../src/composition/createRuntime.js';

describe('List Log Facets', () => {
  describe('when hosts are seeded', () => {
    it('should return value | count lines and matches total', async () => {
      // Given
      const { adapter, handlers } = createInMemoryRuntime();
      adapter.seedEvents([
        { message: 'x', serverHost: 'web-1' },
        { message: 'y', serverHost: 'web-1' },
        { message: 'z', serverHost: 'web-2' },
      ]);

      // When
      const response = await handlers.list_log_facets({
        filter: '*',
        field: 'serverHost',
      });

      // Then
      const text = response.content[0]?.text ?? '';
      assert.match(text, /matches: 3/);
      assert.match(text, /value \| count/);
      assert.match(text, /web-1 \| 2/);
      assert.match(text, /web-2 \| 1/);
    });
  });
});
