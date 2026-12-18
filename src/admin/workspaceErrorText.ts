import { ApiError } from "../api/client";

export function errorText(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    const field = err.fieldErrors ? Object.values(err.fieldErrors)[0]?.[0] : undefined;
    return field ?? err.message;
  }
  return err instanceof Error ? err.message : fallback;
}
