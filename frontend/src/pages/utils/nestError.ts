export interface NestErrorResponse {
  statusCode?: number;
  message?: string | string[];
  error?: string;
}

export function extractNestErrorMessage(
  err: unknown,
  fallback = 'Ocurrió un error al comunicarse con el servidor.',
): string {
  if (!err) return fallback;

  const data = err as NestErrorResponse;
  if (data?.message) {
    return Array.isArray(data.message) ? data.message[0] : data.message;
  }

  if (err instanceof Error && err.message) {
    return err.message;
  }

  return fallback;
}