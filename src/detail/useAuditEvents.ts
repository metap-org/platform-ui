import { useInfiniteQuery, useQueries } from "@tanstack/react-query";
import { useApiQuery } from "../api/useApiQuery";
import { useAuth } from "../auth/AuthContext";
import { apiFetch } from "../api/client";

/** Wire shape is camelCase — `crates/metap-audit/src/entry.rs`'s `AuditTrailEntryRow` derives
 *  `#[serde(rename_all = "camelCase")]`, matching the rest of this crate's JSON surfaces (unlike
 *  `WorkflowEventDto`, which stays snake_case for an existing consumer — see that type's own
 *  comment; this route has no such consumer to preserve). `diff` is `{field: {before, after}}`,
 *  changed keys only — empty for a `delete` or `action` entry, which changes no field itself.
 *  An `action` entry names the declared action in `transitionAction`. */
export type AuditTrailEntryDto = {
  id: string;
  tenantId: string;
  entity: string;
  recordId: string;
  action: "create" | "update" | "delete" | "transition" | "action";
  transitionAction: string | null;
  actorUserId: string | null;
  reason: string | null;
  /** `redacted` stands instead of both values where the entity keeps a field out of its history. */
  diff: Record<string, { before?: unknown; after?: unknown; redacted?: true }>;
  versionAfter: number | null;
  occurredAt: string;
  /** The owning record (the entity's `audit.parent`), when it declares one. */
  parentEntity?: string | null;
  parentId?: string | null;
};

type AuditEventsResponse = { data: AuditTrailEntryDto[] };

/** Create/update/delete/transition history for one record — `GET
 *  /api/{entity}/{id}/audit-events` (`crates/metap-http/src/routes/audit_events.rs`). Distinct
 *  from `useWorkflowEvents` (state-machine transitions only) — `enabled` should be `false` unless
 *  `entity.audit?.enabled` is true, so `RecordDetail`'s "Audit" tab never fires this request for
 *  an entity that never opted into the audit trail. Backend already returns newest-first
 *  (`ORDER BY occurred_at DESC`), unlike `useWorkflowEvents`, so no client-side reverse needed. */
export function useAuditEvents(entityName: string, recordId: string, enabled: boolean) {
  return useApiQuery<AuditEventsResponse, AuditTrailEntryDto[]>(
    ["audit-events", entityName, recordId],
    `/api/${entityName}/${recordId}/audit-events`,
    (response) => response.data,
    enabled,
  );
}

/**
 * Merged, newest-first audit history across several records at once — the cross-entity aggregate
 * a "hub record + everything it owns" custom screen needs (e.g. a zone's own history plus every
 * DdosPolicy/FirewallRule/... that references it), where the exact set of child records is only
 * known at render time. `useAuditEvents` is a fixed one-hook-per-record shape and can't be called
 * in a loop for a dynamic list, so this fans out via `useQueries` instead of `useApiQuery` —
 * same query key shape (`["audit-events", entityName, recordId]`) as `useAuditEvents` uses for a
 * single record, so a record fetched both ways shares one cache entry, not two.
 *
 * Each returned entry already carries its own `entity` field (from the wire shape), so the caller
 * can label/badge/link it per source without this hook needing any business-entity knowledge of
 * its own — it only ever sees "a list of (entity, id) pairs".
 */
export function useAuditEventsForRecords(
  records: { entityName: string; recordId: string }[],
  enabled: boolean,
) {
  const { status } = useAuth();
  const results = useQueries({
    queries: records.map(({ entityName, recordId }) => ({
      queryKey: ["audit-events", entityName, recordId],
      queryFn: () => apiFetch<AuditEventsResponse>(`/api/${entityName}/${recordId}/audit-events`),
      enabled: status === "authenticated" && enabled,
    })),
  });

  const isLoading = enabled && results.some((r) => r.isLoading);
  const error = results.find((r) => r.error)?.error ?? null;
  const data = results.every((r) => r.data)
    ? results
        .flatMap((r) => r.data?.data ?? [])
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    : undefined;

  return { data, isLoading, error };
}

export type AuditFeedFilters = {
  /** Also the history of the record's children (entities whose `audit.parent` points here). */
  includeChildren?: boolean;
  actions?: AuditTrailEntryDto["action"][];
  entities?: string[];
  actorUserId?: string;
};

type AuditPageResponse = {
  data: AuditTrailEntryDto[];
  /** `archivedBefore` is set on the last page when entries up to then may only be in the archive. */
  page?: { nextCursor: string | null; archivedBefore?: string | null };
};

/** One record's history as server-side pages (`?cursor=&limit=`), newest first, with the
 *  server's filters — what `AuditLog` renders. `fetchNextPage` loads the next page. */
export function useAuditFeed(
  entityName: string,
  recordId: string,
  filters: AuditFeedFilters,
  enabled: boolean,
  pageSize = 50,
) {
  const { status } = useAuth();
  return useInfiniteQuery({
    queryKey: ["audit-feed", entityName, recordId, filters, pageSize],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: String(pageSize) });
      if (filters.includeChildren) params.set("includeChildren", "true");
      if (filters.actions?.length) params.set("actions", filters.actions.join(","));
      if (filters.entities?.length) params.set("entities", filters.entities.join(","));
      if (filters.actorUserId) params.set("actor", filters.actorUserId);
      if (pageParam) params.set("cursor", pageParam);
      return apiFetch<AuditPageResponse>(
        `/api/${entityName}/${recordId}/audit-events?${params.toString()}`,
      );
    },
    getNextPageParam: (last) => last.page?.nextCursor ?? undefined,
    enabled: enabled && status === "authenticated",
  });
}
