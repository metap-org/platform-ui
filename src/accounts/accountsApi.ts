import { useQuery } from "@tanstack/react-query";
import { apiFetch, ApiError } from "../api/client";
import type { TFunction } from "i18next";

/** Signing in once for all workspaces: `/auth/with/*` of metap, and the routes of the accounts service of
 *  `tenant-manager`. */

export type SignInWays = {
  /** `accounts` (this app is a workspace, its people sign in elsewhere) and `google`. */
  providers: string[];
  /** Whether a password works at this address. */
  password: boolean;
};

const ONLY_PASSWORD: SignInWays = { providers: [], password: true };

/** How people can sign in at this address. An older server has no such route, and knows passwords only. */
export function useSignInWays() {
  return useQuery({
    queryKey: ["sign-in-ways"],
    staleTime: Infinity,
    queryFn: async () => {
      try {
        return (await apiFetch<{ data: SignInWays }>("/auth/with")).data;
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return ONLY_PASSWORD;
        throw error;
      }
    },
  });
}

/** Where a sign-in through a provider starts. `link` ties the account of whoever is signed in to it; `again`
 *  has them prove once more who they are. */
export function startWith(
  provider: string,
  next = "/",
  { link = false, again = false, at = "" } = {},
): string {
  const query = new URLSearchParams({ next });
  if (link) query.set("link", "1");
  if (again) query.set("again", "1");
  return `${at}/auth/with/${provider}/start?${query}`;
}

const PROBLEMS = [
  "sso_failed",
  "no_tenant_access",
  "account_disabled",
  "invitation_invalid",
  "second_factor_needed",
  "email_not_proven",
  "already_member",
  "sso_required",
  "unauthorized",
];

/** What the `?error=` of `/login` means. */
export function describeSignInProblem(code: string, t: TFunction): string {
  return t(PROBLEMS.includes(code) ? `accounts.problem_${code}` : "accounts.problem_sso_failed");
}

export type MyWorkspace = {
  tenantId: string;
  name: string;
  url: string;
  state: "active" | "invited";
};

export function useMyWorkspaces() {
  return useQuery({
    queryKey: ["my-workspaces"],
    queryFn: async () => (await apiFetch<{ data: MyWorkspace[] }>("/me/workspaces")).data,
  });
}

export type MyAccount = { email: string; name: string; providers: string[] };

export function useMyAccount() {
  return useQuery({
    queryKey: ["my-account"],
    queryFn: async () => (await apiFetch<{ data: MyAccount }>("/me/account")).data,
  });
}

export async function makeWorkspace(name: string, address: string) {
  const { data } = await apiFetch<{ data: MyWorkspace }>("/me/workspaces", {
    method: "POST",
    body: JSON.stringify({ name, address }),
  });
  return data;
}

/** Answers the same whether there is an account or not. The mail says which. */
export async function signUp(email: string) {
  await apiFetch("/auth/signup", { method: "POST", body: JSON.stringify({ email }) });
}
