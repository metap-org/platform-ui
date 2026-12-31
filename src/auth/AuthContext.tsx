import { createContext, useContext, useMemo, useCallback, useEffect } from "react";
import type { ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../api/client";
import { onSessionExpired } from "../api/sessionEvents";
import { CURRENT_USER_STALE_MS, isSignedOut, retryUnlessSignedOut } from "./useCurrentUser";

export type AuthStatus = "unknown" | "authenticated" | "anonymous";

type AuthContextValue = {
  /** `"unknown"` until the initial `GET /auth/me` check resolves (once per app load — react-query
   *  dedupes this against any other `["currentUser"]` consumer, e.g. `useCurrentUser`, so it's
   *  never a second network call). Every protected `useApiQuery`/`useApiMutation`/etc. gates on
   *  `status === "authenticated"`, same role `token !== null` played before the cookie migration. */
  status: AuthStatus;
  /** Call once the backend has already set the session cookie (a successful `POST /auth/login`)
   *  so the rest of the app treats the caller as signed in immediately, instead of waiting on the
   *  next `["currentUser"]` refetch. Clears the query cache first — same reason the old
   *  `setToken` did: nothing fetched under the previous (or no) session should linger.
   *
   *  **Awaits `status` actually reflecting the new session before resolving** (2026-09-04) — a
   *  caller that navigates right after calling this, without awaiting it, raced the refetch:
   *  `queryClient.clear()` alone doesn't update `status` synchronously, so the destination
   *  route's `RequireAuth` could still read the *pre-login* "anonymous" value on its very first
   *  render and bounce straight back to `/login` — found live (`LoginForm`'s `handleSubmit`,
   *  the only caller). Await this before navigating and that race can't happen. */
  markAuthenticated: () => Promise<void>;
  /** `POST /auth/logout` to clear the session cookie server-side (a client can't clear a
   *  `HttpOnly` cookie itself), then resets local state and **awaits `status` actually settling
   *  to "anonymous"** before resolving — same reasoning as `markAuthenticated`'s doc comment,
   *  mirrored here so a caller that navigates to `/login` right after `await logout()` doesn't
   *  land while `status` still reads stale "authenticated" (which would otherwise make
   *  `LoginForm`'s own effect immediately navigate back home). Swallows a `POST /auth/logout`
   *  network failure — the caller is about to be treated as logged out either way, and a logout
   *  that couldn't reach the server is not worth blocking on or surfacing as an error. */
  logout: () => Promise<void>;
  /** Where people sign in before they choose a workspace, such as `https://app.example.com`. Unset for
   *  an app that signs people in itself. */
  accountsUrl?: string;
};

// The browser is on its way to another address. What still runs here must not send it elsewhere.
let leaving = false;
export const isLeaving = () => leaving;

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

type MeResponse = { data: unknown };

export function AuthProvider({
  children,
  accountsUrl,
}: {
  children: ReactNode;
  /** The origin of the accounts service of `tenant-manager`, for an app that is a workspace of it. The
   *  account menu then leads there, and signing out ends that session too (mount `SignedOutPage` at
   *  `/signed-out` there). */
  accountsUrl?: string;
}) {
  const queryClient = useQueryClient();

  // The single source of truth for "am I logged in" — deliberately not gated behind itself (it
  // must run unconditionally on every mount to determine `status` in the first place, unlike
  // every other query in this package). `retry`: a 401 here means "not logged in", not a transient
  // failure worth retrying. Anything else says nothing about the session.
  // `refetchInterval` — Part B of the original feature brief: the
  // backend's `GET /auth/me` reissues the session/CSRF cookies with a fresh
  // `auth.sessionTtlSeconds` window on every call, as long as the caller is still within
  // `auth.sessionAbsoluteMaxSeconds` of their original login (`crates/metap-http/src/routes/auth.rs`'s
  // `try_refresh_session`). Polling here is what actually drives that sliding refresh for a
  // continuously-active tab — without it, `me` would only ever run once per mount/focus/reconnect,
  // never during a long stretch of uninterrupted use, and the session would still expire on the
  // backend's fixed TTL regardless of activity. 20 minutes is deliberately well under the default
  // 1h TTL (`AUTH_SESSION_TTL_SECONDS`'s default) so there's real margin against clock drift/a slow
  // network before the cookie's own `Max-Age` would otherwise run out between polls.
  // `refetchIntervalInBackground` defaults to `false`, so this pauses while the tab is hidden
  // rather than polling a backgrounded/closed-lid browser forever.
  const me = useQuery({
    queryKey: ["currentUser"],
    queryFn: () => apiFetch<MeResponse>("/auth/me"),
    retry: retryUnlessSignedOut,
    // Same key as `useCurrentUser`, and each observer decides on its own whether the data is stale
    // when it mounts: this one must agree, or the provider would re-ask on every remount itself.
    staleTime: CURRENT_USER_STALE_MS,
    refetchInterval: 20 * 60 * 1000,
  });

  // A refresh that failed for another reason (the server restarts, the network is gone, too many
  // requests) leaves the session as it was: sending the person to the login page would throw away
  // what they were typing.
  const lost = me.isError && (isSignedOut(me.error) || me.data === undefined);
  const status: AuthStatus = me.isLoading ? "unknown" : lost ? "anonymous" : "authenticated";

  // the original feature brief — without this, a 401 from some
  // *other* query/mutation (not `me` itself) never updates `status`: react-query only re-runs
  // `me` on mount/window-focus/reconnect by default, so a session that expired mid-use left
  // `status` stuck on stale "authenticated" until the user happened to refocus the tab, and
  // `RequireAuth`'s existing redirect-to-`/login` branch (gated on `status === "anonymous"`)
  // never fired. `refetchQueries` (not `invalidateQueries`) forces it right now regardless of
  // `staleTime`.
  useEffect(() => {
    return onSessionExpired(() => {
      void queryClient.refetchQueries({ queryKey: ["currentUser"], type: "active" });
    });
  }, [queryClient]);

  // Found live (2026-09-05, WAF portal): a bare `queryClient.clear()` followed immediately by
  // `refetchQueries({queryKey: ["currentUser"], type: "active"})` races with the `me` observer
  // above. `clear()` synchronously removes the `["currentUser"]` query from the cache; whether
  // `refetchQueries`'s own cache scan (right after, same tick) still finds anything to refetch
  // depends on whether the observer has already recreated the query object by then — it usually
  // has, but not always, and when it loses, `refetchQueries` matches nothing, resolves as a
  // silent no-op, and this function's promise resolves with `status` never actually settling to
  // "authenticated". A caller that then navigates (`LoginForm`) lands on a route whose
  // `RequireAuth` reads a stuck "unknown"/stale status forever — no error, just a login that
  // "does nothing" every so often. Fix: never remove the `currentUser` query itself — refetch it
  // directly (it's always active, so this can't fail to find it) and only *then* drop every other
  // cached query (previous session's tenant-scoped data), which is the actual thing `clear()` was
  // for.
  const markAuthenticated = useCallback(async () => {
    await queryClient.refetchQueries({ queryKey: ["currentUser"], type: "active" });
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "currentUser" });
  }, [queryClient]);

  const logout = useCallback(async () => {
    await apiFetch("/auth/logout", { method: "POST" }).catch(() => undefined);
    if (accountsUrl) {
      // Without this the sign-in page here would find the session there and open the workspace again.
      leaving = true;
      window.location.assign(`${accountsUrl}/signed-out`);
      return new Promise<void>(() => undefined);
    }
    await queryClient.refetchQueries({ queryKey: ["currentUser"], type: "active" });
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "currentUser" });
  }, [queryClient, accountsUrl]);

  const value = useMemo(
    () => ({ status, markAuthenticated, logout, accountsUrl }),
    [status, markAuthenticated, logout, accountsUrl],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }

  return context;
}
