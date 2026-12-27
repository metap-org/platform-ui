import type { ReactNode } from "react";
import { useCurrentUser, type CurrentUser } from "./useCurrentUser";

/** True once `useCurrentUser()` resolves and the caller holds any of `role`. UI-only gating —
 * the server re-checks via `AdminContext` regardless, so a false negative here is just a
 * hidden button, never a security boundary. */
export function useHasRole(role: string | string[]): boolean {
  const { data: user } = useCurrentUser();
  const required = Array.isArray(role) ? role : [role];

  if (!user) {
    return false;
  }

  return required.some((r) => user.roles.includes(r));
}

/** Whether `user` administers the scope: a workspace admin does, and so does whoever holds the
 *  `admin` role in it. A backend that does not say which scoped roles the caller has (up to metap
 *  1.4.0) counts as yes: the server decides, and hiding would lock the scope's own admins out. */
export function administersScope(
  user: CurrentUser | undefined,
  scopeType: string,
  scopeId: string,
): boolean {
  if (!user) return false;
  if (user.roles.includes("admin") || !user.scopedRoles) return true;
  return user.scopedRoles.some(
    (r) => r.role === "admin" && r.scopeType === scopeType && r.scopeId === scopeId,
  );
}

/** Renders `children` only if the current user holds any of `roles`, `fallback` otherwise
 * (nothing by default). Hides while `useCurrentUser()` is still loading, to avoid a flash of
 * gated content before roles resolve. */
export function Can({
  roles,
  children,
  fallback = null,
}: {
  roles: string | string[];
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const allowed = useHasRole(roles);
  return <>{allowed ? children : fallback}</>;
}
