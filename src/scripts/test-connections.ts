#!/usr/bin/env node

import { OutputLimits } from '../domain/OutputLimits.js';
import {
  DatasetHttpAdapter,
  validateDatasetBaseUrl,
} from '../clients/dataset-client.js';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    console.error(`Missing env: ${name}`);
    process.exit(1);
  }
  return value.trim();
}

function mask(value: string): string {
  if (value.length <= 8) return '***';
  return `${value.slice(0, 2)}***${value.slice(-2)}`;
}

async function main(): Promise<void> {
  const token = requireEnv('DATASET_READ_TOKEN');
  const baseUrl = validateDatasetBaseUrl(requireEnv('DATASET_BASE_URL'));

  console.error(
    `Smoke: POST ${baseUrl}/api/numericQuery (token=${mask(token)})`,
  );

  const client = new DatasetHttpAdapter({
    baseUrl,
    token,
    timeoutMs: OutputLimits.HTTP_TIMEOUT_MS,
  });

  const page = await client.count({
    filter: 'severity >= 0',
    window: {
      startTime: OutputLimits.DEFAULT_START_TIME,
      endTime: OutputLimits.DEFAULT_END_TIME,
    },
    priority: OutputLimits.DEFAULT_PRIORITY,
  });

  console.error(`OK: count=${page.count}`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes(process.env.DATASET_READ_TOKEN ?? '\0')) {
    console.error('FAIL: upstream error (token redacted)');
  } else {
    console.error('FAIL:', message);
  }
  process.exit(1);
});
