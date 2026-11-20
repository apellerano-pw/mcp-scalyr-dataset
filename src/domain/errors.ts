export class DomainError extends Error {
  constructor(
    message: string,
    readonly code: 'INVALID' = 'INVALID',
  ) {
    super(message);
    this.name = 'DomainError';
  }
}
