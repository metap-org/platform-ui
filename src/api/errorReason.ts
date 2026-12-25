import { ApiError } from "./client";

/** Why the server refused something, with the fields that were wrong. Undefined when nobody knows. */
export function errorReason(failure: unknown): string | undefined {
  if (failure instanceof ApiError && failure.fieldErrors) {
    const reasons = Object.values(failure.fieldErrors).flat();
    if (reasons.length > 0) return reasons.join(", ");
  }
  return failure instanceof Error ? failure.message : undefined;
}
