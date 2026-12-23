/** An error from the API, in its `{ error: { code, message, details } }` shape. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ErrorBody {
  error?: { code?: string; message?: string; details?: unknown };
}

export async function toApiError(res: Response): Promise<ApiError> {
  const body = (await res.json().catch(() => null)) as ErrorBody | null;
  const message = body?.error?.message ?? `Request failed (${res.status})`;
  return new ApiError(res.status, body?.error?.code ?? 'HTTP_ERROR', message, body?.error?.details);
}

export const networkError = (): ApiError =>
  new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check that the API is running.');

/** A message fit for a toast, for any thrown value. */
export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return 'Something went wrong';
}
