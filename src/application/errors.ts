export type ApplicationErrorCode =
  | 'INVALID'
  | 'UPSTREAM_AUTH'
  | 'RATE_LIMIT'
  | 'UPSTREAM'
  | 'TIMEOUT';

export class ApplicationError extends Error {
  constructor(
    message: string,
    readonly code: ApplicationErrorCode,
    readonly waitSeconds?: number,
  ) {
    super(message);
    this.name = 'ApplicationError';
  }
}
