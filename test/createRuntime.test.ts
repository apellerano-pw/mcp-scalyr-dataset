import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  createHttpRuntime,
  requireEnv,
} from '../src/composition/createRuntime.js';
import { validateDatasetBaseUrl } from '../src/clients/dataset-client.js';

function listFiles(dir: string): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...listFiles(full));
    } else if (full.endsWith('.ts')) {
      files.push(full);
    }
  }
  return files;
}

describe('Stdio composition', () => {
  describe('when DATASET_READ_TOKEN is missing', () => {
    it('should fail with the env name only', () => {
      // Given
      const env = {
        DATASET_BASE_URL: 'https://app.scalyr.com',
      } as NodeJS.ProcessEnv;

      // When / Then
      assert.throws(
        () => createHttpRuntime(env),
        (error: unknown) =>
          error instanceof Error &&
          error.message.includes('DATASET_READ_TOKEN') &&
          !/Bearer|sk-|token-here/i.test(error.message),
      );
      assert.throws(() => requireEnv('DATASET_READ_TOKEN_MISSING_FOR_TEST'), {
        message: /DATASET_READ_TOKEN_MISSING_FOR_TEST/,
      });
    });
  });

  describe('when DATASET_BASE_URL is http', () => {
    it('should reject non-HTTPS URLs', () => {
      // Given / When / Then
      assert.throws(
        () => validateDatasetBaseUrl('http://app.scalyr.com'),
        /https/i,
      );
      assert.throws(
        () =>
          createHttpRuntime({
            DATASET_READ_TOKEN: 'tok',
            DATASET_BASE_URL: 'http://app.scalyr.com',
          } as NodeJS.ProcessEnv),
        /https/i,
      );
    });
  });

  describe('when scanning src/', () => {
    it('should not contain console.log', () => {
      // Given
      const root = join(process.cwd(), 'src');
      const files = listFiles(root);

      // When
      const offenders = files.filter((file) =>
        readFileSync(file, 'utf8').includes('console.log'),
      );

      // Then
      assert.deepEqual(offenders, []);
    });
  });
});
