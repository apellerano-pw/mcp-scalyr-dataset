import { OutputLimits } from '../domain/OutputLimits.js';
import { ApplicationError } from './errors.js';

const POWERQUERY_PIPE_RE =
  /\|\s*(?:group\b|sort\b|filter\b|let\b|join\b|timebucket\b|count\s*\()/i;

export const POWERQUERY_PIPE_HINT =
  '| group, | sort, | count(, | filter, | let, | join, or | timebucket; | columns alone is rejected';

export function requirePowerQuery(query: string): string {
  const trimmed = query.trim();
  if (!trimmed) {
    throw new ApplicationError('query is required', 'INVALID');
  }
  if (trimmed.length > OutputLimits.HARD_MAX_POWERQUERY_QUERY_CHARS) {
    throw new ApplicationError(
      `query exceeds ${OutputLimits.HARD_MAX_POWERQUERY_QUERY_CHARS} characters`,
      'INVALID',
    );
  }
  if (!POWERQUERY_PIPE_RE.test(trimmed)) {
    throw new ApplicationError(
      `power_query requires a pipe stage (${POWERQUERY_PIPE_HINT})`,
      'INVALID',
    );
  }
  return trimmed;
}
