import { OutputLimits } from '../domain/OutputLimits.js';
import { ApplicationError } from './errors.js';

export function requireFilter(filter: string): string {
  const trimmed = filter.trim();
  if (!trimmed) {
    throw new ApplicationError(
      'filter is required (use a field clause such as severity >= 5; empty string is rejected)',
      'INVALID',
    );
  }
  if (trimmed.length > OutputLimits.MAX_FILTER_CHARS) {
    throw new ApplicationError(
      `filter exceeds ${OutputLimits.MAX_FILTER_CHARS} characters`,
      'INVALID',
    );
  }
  return trimmed;
}
