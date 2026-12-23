export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const badRequest = (code: string, message: string): AppError =>
  new AppError(400, code, message);

export const unauthorized = (message = 'Authentication required'): AppError =>
  new AppError(401, 'UNAUTHORIZED', message);

export const forbidden = (message = 'You do not have permission to do this'): AppError =>
  new AppError(403, 'FORBIDDEN', message);

export const notFound = (what: string): AppError =>
  new AppError(404, 'NOT_FOUND', `${what} not found`);

export const conflict = (code: string, message: string): AppError =>
  new AppError(409, code, message);
