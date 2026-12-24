# TOOL_SPEC — mcp-scalyr-dataset

## Goal

Let an agent search, count, facet, and aggregate DataSet/Scalyr logs with a Log Read key.

## Non-goals

- Log write / ingest
- Configuration file APIs (`getFile`, `putFile`, users/groups)
- timeseriesQuery
- Auto-pagination of all matches
- Live tail
- HTTP/SSE MCP transport
- OAuth
- Project `.env` / `dotenv`
- Wrapping npm `mcp-server-dataset` or the Python kmcp stub
- MCP Resources / Prompts

## Research summary

- API docs: https://app.scalyr.com/help/api
- Query language: https://app.scalyr.com/help/query-language
- Auth: Bearer Log Read Access token; base URL operator-set (`DATASET_BASE_URL`)
- SDK: thin `fetch` in HTTP adapter (no official query SDK)
- Existing MCP: do not reuse (wrong defaults / privilege / JSON dumps)
- Language: TypeScript
- Transport: stdio
- Residual risks: prompt injection in log lines; shared bot identity; DataSet CPU 429

## Identity & credentials

| Env var | Required | Purpose |
|---------|----------|---------|
| `DATASET_READ_TOKEN` | yes | Log Read Access Bearer token |
| `DATASET_BASE_URL` | yes | HTTPS region host (US `https://app.scalyr.com` or EU `https://app.eu.scalyr.com`) |

**Secret location:** user agent mcp.json `env` (not project `.env`).

Scopes: Log Read Access only. Config Read / Write never required.
Identity: shared read-bot (v1).

## v1 posture

- [x] read-only
- [ ] writes included (user confirmed)
- [ ] destructive included (user confirmed)

## Tools

| Name | Job | Annotations (R/D/I/O) | Output format | Endpoint |
|------|-----|----------------------|---------------|----------|
| `search_logs` | Small page of matching events | T/F/T/T | compact fenced pipe table | `POST /api/query` |
| `count_logs` | Volume check before search | T/F/T/T | short key lines | `POST /api/numericQuery` |
| `list_log_facets` | Top values for one field | T/F/T/T | `value \| count` table | `POST /api/facetQuery` |
| `power_query` | PowerQuery table (not dump) | T/F/T/T | compact header + pipe table | `POST /api/powerQuery` |

R=readOnlyHint D=destructiveHint I=idempotentHint O=openWorldHint

Recommended agent workflow: `list_log_facets` or `count_logs` first, then `search_logs` with a tight filter. Use `power_query` for group/sort/filter/let/join/timebucket, not for dumping messages.

### Tool detail — `search_logs`

- Required params: `filter` (non-empty field clause such as `severity >= 5` or `serverHost contains "api"`; do not use a lone `*` as match-all)
- Optional params: `start_time` (default `15m`), `end_time` (default `0h`), `max_count` (default 25, hard max 50), `page_mode` (`head`\|`tail`, default `tail`), `columns` (default timestamp,severity,serverHost,logfile,message), `continuation_token`, `priority` (`low`\|`high`, default `low`)
- Caps: one page per call; relative windows snapshotted to epoch-ms; `more: yes` + `continuation_token` only when the page is full; never auto-followed
- When `continuation_token` set: reuse the snapshotted absolute `start_time`/`end_time` from page 1
- Output metadata: `filter`, `window`, `page_mode`, `max_count`, `more`, optional token, pipe table, `cpu_ms` (milliseconds)
- Errors: INVALID / UPSTREAM_AUTH / RATE_LIMIT / timeout; empty → `No matching events.`

### Tool detail — `count_logs`

- Required: `filter` (field clause; max 1000 chars)
- Optional: `start_time`, `end_time`, `priority`
- Output: `count:`, `filter:`, `window:`, `cpu_ms:` — no event bodies

### Tool detail — `list_log_facets`

- Required: `filter`, `field`
- Optional: `start_time`, `end_time`, `max_values` (default 20, max 50), `priority`
- HTTP: `POST /api/facetQuery` with `queryType=facet` and `maxCount`
- Output: `value | count` lines + `matches:` total

### Tool detail — `power_query`

- Required: `query` (must include `| group`, `| sort`, `| count(`, `| filter`, `| let`, `| join`, or `| timebucket`; `| columns` alone rejected; max 2000 chars)
- Optional: `start_time`, `end_time`, `priority`
- Row cap: first 30 rows; remainder noted
- Errors: reject without an allowed pipe stage (no HTTP)

## Deferred (v2)

| Item | Why deferred |
|------|----------------|
| getFile / config APIs | over-privilege |
| timeseriesQuery | not needed for incident search |
| teamEmails / personal Log Read | shared bot enough for v1 |
| auto-pagination | CPU 429 + token blowup |
| HTTP MCP transport | stdio only in v1 |
| npm publish scope | local bin enough for Cursor |

## Security notes

- Search, facet and PowerQuery tables have a 12,000-character total budget including fences and truncation notices.
- Client isolation is required for production logs. Server instructions are advisory, not authorization controls.
- Untrusted content: allowlist columns → truncate → redact → untrusted fence
- Secrets never in tool args, request body, stdout logs, or README
- HTTPS-only `DATASET_BASE_URL`; no userinfo; not overridable by tools
- No write/config/generic-HTTP tools
- Residual lethal trifecta: private logs + untrusted text + agent tools — no exfil tool

## Hexagonal mapping (ADR-002)

- `src/clients` = outbound HTTP adapters
- `src/tools` = inbound MCP adapters
- `src/adapters/outbound/memory` + `src/adapters/inbound/test` complete the Cockburn pair
- Domain/application import neither MCP SDK nor fetch

## Verification

- [x] unit tests per tool / use case (in-memory)
- [x] HTTP adapter mock-fetch tests
- [x] formatter tests (fence, redact, NFR-001)
- [x] test-connections script
- [x] build + CI + depcruise
- [x] annotations present
- [x] schema sync checked
- [x] `mcp-maker qc` PASS (or WARN accepted)
- [x] agent audit checklist complete
