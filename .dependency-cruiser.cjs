/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'domain-no-infra',
      severity: 'error',
      comment: 'Domain must not import MCP SDK, clients, tools, or Node fetch wrappers.',
      from: { path: '^src/domain' },
      to: {
        path: '^src/(clients|tools|adapters|composition|index\\.ts)',
      },
    },
    {
      name: 'domain-no-sdk',
      severity: 'error',
      from: { path: '^src/domain' },
      to: { path: '@modelcontextprotocol' },
    },
    {
      name: 'application-no-infra',
      severity: 'error',
      comment: 'Application may only import domain and port types — not adapters.',
      from: { path: '^src/application' },
      to: {
        path: '^src/(clients|tools|adapters|composition|index\\.ts)',
      },
    },
    {
      name: 'application-no-sdk',
      severity: 'error',
      from: { path: '^src/application' },
      to: { path: '@modelcontextprotocol' },
    },
    {
      name: 'no-circular',
      severity: 'warn',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: {
      path: 'node_modules',
    },
    tsPreCompilationDeps: true,
    combinedDependencies: true,
  },
};
