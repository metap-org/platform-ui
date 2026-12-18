import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch, ApiError } from "../api/client";
import { useApiQuery } from "../api/useApiQuery";
import type { PolicyCondition } from "./policyCondition";

/** `condition` is a real `PolicyCondition` (see `./policyCondition.ts`), not `unknown` — the
 *  single hand-typed mirror of `crates/metap-permission/src/policy_condition/types.rs`'s wire
 *  shape. `subject`/`effect` stay plain strings (`"context"|"record"`, `"allow"|"deny"`)
 *  rather than a second enum type — narrow only where a caller actually branches on them
 *  (`isBasicShapedRow`, the matrix/advanced-panel components). */
export type AdminPolicy = {
  id: string;
  tenantId: string;
  entity: string;
  action: string;
  field: string | null;
  subject: string;
  roles: string[] | null;
  condition: PolicyCondition | null;
  effect: string;
  createdBy: string | null;
};

export type CronJob = {
  id: string;
  tenantId: string;
  name: string;
  enabled: boolean;
  cronExpr: string;
  timezone: string;
  targetType: string;
  targetConfig: unknown;
  dispatchMode: string;
  nextRunAt: string;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
};

export type CronJobRun = {
  id: string;
  tenantId: string;
  jobId: string;
  status: string;
  scheduledFor: string;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  responseSummary: unknown;
  createdAt: string;
};

// --- Users --- moved to ./userAdminApi.ts (roadmap 113).

// --- Policies --- (`/admin/policies*`)

export function useAdminPolicies(entity?: string, enabled = true) {
  const q = entity ? `?entity=${encodeURIComponent(entity)}` : "";
  return useApiQuery<{ data: AdminPolicy[] }, AdminPolicy[]>(
    ["admin", "policies", entity ?? null],
    `/admin/policies${q}`,
    (response) => response.data,
    enabled,
  );
}

export function useCreateAdminPolicy() {
  return useMutation<
    AdminPolicy,
    ApiError,
    {
      entity: string;
      action: string;
      roles?: string[];
      condition?: PolicyCondition | null;
      field?: string;
      subject?: string;
      effect?: string;
    }
  >({
    mutationFn: (body) =>
      apiFetch<{ data: AdminPolicy }>("/admin/policies", {
        method: "POST",
        body: JSON.stringify(body),
      }).then((r) => r.data),
  });
}

export function useDeleteAdminPolicy() {
  const queryClient = useQueryClient();

  return async function deletePolicy(id: string) {
    await apiFetch(`/admin/policies/${encodeURIComponent(id)}`, { method: "DELETE" });
    await queryClient.invalidateQueries({ queryKey: ["admin", "policies"] });
  };
}

/** The RBAC permission matrix's single save call (`PermissionMatrix.tsx`) — replaces the entire
 *  basic-shaped policy set for `entity` with exactly `grants` in one atomic backend transaction
 *  (`PUT /admin/policies/matrix`), instead of firing one create/delete per checkbox click.
 *  `role: null` means the matrix's pinned "Everyone" row (an open, `roles IS NULL` policy). Never
 *  touches an Advanced-tab policy. */
export function useSyncMatrixPolicies() {
  return useMutation<
    AdminPolicy[],
    ApiError,
    { entity: string; grants: { role: string | null; action: string }[] }
  >({
    mutationFn: (body) =>
      apiFetch<{ data: AdminPolicy[] }>("/admin/policies/matrix", {
        method: "PUT",
        body: JSON.stringify(body),
      }).then((r) => r.data),
  });
}

/** The fixed action set a policy can grant (`GET /metadata/actions`, backed by
 *  `EntityAction::ALL` — `crates/metap-permission/src/context.rs`) — single source of truth for
 *  the matrix's action columns and the Advanced form's action picker, instead of a second
 *  hand-typed mirror of this list. */
export function useKnownActions() {
  return useApiQuery<{ data: string[] }, string[]>(
    ["metadata", "actions"],
    "/metadata/actions",
    (response) => response.data,
  );
}

// --- Cron jobs --- (`/admin/cron-jobs*`)

export function useAdminCronJobs() {
  return useApiQuery<{ data: CronJob[] }, CronJob[]>(
    ["admin", "cronJobs"],
    "/admin/cron-jobs",
    (response) => response.data,
  );
}

export function useCronJobRuns(jobId: string | null) {
  return useApiQuery<{ data: CronJobRun[] }, CronJobRun[]>(
    ["admin", "cronJobs", jobId, "runs"],
    `/admin/cron-jobs/${encodeURIComponent(jobId ?? "")}/runs`,
    (response) => response.data,
    jobId !== null,
  );
}

export function useCreateAdminCronJob() {
  return useMutation<
    CronJob,
    ApiError,
    {
      name: string;
      cronExpr: string;
      timezone: string;
      targetType: string;
      targetConfig: unknown;
      dispatchMode: string;
      enabled: boolean;
    }
  >({
    mutationFn: (body) =>
      apiFetch<{ data: CronJob }>("/admin/cron-jobs", {
        method: "POST",
        body: JSON.stringify(body),
      }).then((r) => r.data),
  });
}

/** Row-level actions (update/delete) need a per-job id — see `useAdminRoleActions`'s doc comment
 *  for why this bypasses a bound `useMutation` hook. */
export function useAdminCronJobActions() {
  const queryClient = useQueryClient();

  async function toggleEnabled(job: CronJob) {
    await apiFetch(`/admin/cron-jobs/${encodeURIComponent(job.id)}`, {
      method: "PATCH",
      body: JSON.stringify({ enabled: !job.enabled }),
    });
    await queryClient.invalidateQueries({ queryKey: ["admin", "cronJobs"] });
  }

  async function deleteJob(id: string) {
    await apiFetch(`/admin/cron-jobs/${encodeURIComponent(id)}`, { method: "DELETE" });
    await queryClient.invalidateQueries({ queryKey: ["admin", "cronJobs"] });
  }

  return { toggleEnabled, deleteJob };
}
