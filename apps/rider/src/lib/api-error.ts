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
  new ApiError(
    0,
    'NETWORK_ERROR',
    'Cannot reach the server. Check your internet.\nServer se connect nahi ho pa raha.',
  );

export const timeoutError = (): ApiError =>
  new ApiError(
    0,
    'TIMEOUT',
    'The server is taking too long. Try again.\nServer jawab nahi de raha, dobara try karo.',
  );

/** A short message a rider can read, for any thrown value. */
export function errorMessage(err: unknown): string {
  // A zod error's message is JSON; show the first issue instead. Checked by shape, not instanceof,
  // because @routekart/shared may resolve its own copy of zod.
  if (isZodLike(err)) return err.issues[0]?.message ?? 'Please check what you typed.';
  if (err instanceof Error) return err.message;
  return 'Something went wrong. Try again.';
}

function isZodLike(err: unknown): err is { issues: { message: string }[] } {
  return (
    err instanceof Error &&
    err.name === 'ZodError' &&
    Array.isArray((err as { issues?: unknown }).issues)
  );
}
