#!/usr/bin/env node

import { startServer } from './composition/createRuntime.js';

startServer().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`mcp-scalyr-dataset failed to start: ${message}`);
  process.exit(1);
});
