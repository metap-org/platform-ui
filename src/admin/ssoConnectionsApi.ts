import { useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../api/client";
import { useApiQuery } from "../api/useApiQuery";
import type { SsoDomain } from "./workspaceAdvancedApi";

/**
 * Single sign-on connections (roadmap 133): each identity provider is a connection with its own
 * domains. A connection may belong to a scope (a set of records such as one account), whose admins
 * then run it and whose roles it gives. REST on the token issuer, `/admin/sso/connections*`: a
 * workspace admin sees every connection, a scope's admin only that scope's.
 */

export type SsoProtocol = "oidc" | "saml";

/** The scope a connection belongs to; absent for the whole workspace. */
export type SsoScope = { type: string; id: string };

export type SsoConnection = {
  id: string;
  name: string;
  protocol: SsoProtocol;
  enabled: boolean;
  /** Password and passkey sign-in refused for addresses in the connection's verified domains. */
  enforced: boolean;
  scopeType?: string;
  scopeId?: string;
  defaultRole: string;
  postLoginRedirect: string;
  roleClaim: string;
  roleMap: Record<string, string>;
  /** Each domain the connection owns; it routes sign-ins only once verified. */
  domains: SsoDomain[];
  oidc?: {
    issuerUrl: string;
    clientId: string;
    /** The secret is write-only: never returned, only whether one is stored. */
    hasClientSecret: boolean;
    scopes: string[];
    /** The callback URL to register at the provider. */
    redirectUri: string;
  };
  saml?: {
    idpMetadataUrl: string;
    idpEntityId: string;
    idpSsoUrl: string;
    emailAttribute: string;
    nameIdFormat: string;
    /** Register these at the provider. */
    entityId: string;
    acsUrl: string;
    metadataUrl: string;
  };
};

export type SsoConnectionInput = {
  name: string;
  /** Fixed once the connection exists. */
  protocol: SsoProtocol;
  /** Fixed once the connection exists; only sent when it is created. */
  scopeType?: string;
  scopeId?: string;
  enabled: boolean;
  enforced: boolean;
  defaultRole: string;
  postLoginRedirect: string;
  roleClaim: string;
  roleMap: Record<string, string>;
  oidc?: {
    issuerUrl: string;
    clientId: string;
    /** Empty keeps the stored secret (required when the connection is created). */
    clientSecret: string;
    scopes: string[];
  };
  saml?: {
    /** Metadata as a URL (fetched when saved) or as XML; neither keeps what is stored. */
    idpMetadataUrl?: string;
    idpMetadataXml?: string;
    emailAttribute: string;
    nameIdFormat?: string;
  };
};

export type SsoConnectionTest = { ok: boolean; problem?: string };

const CONNECTIONS_KEY = ["workspace", "ssoConnections"];

/** The connections the caller may see: all for a workspace admin, a scope's own for its admin. */
export function useSsoConnections() {
  return useApiQuery<{ connections: SsoConnection[] }, SsoConnection[]>(
    CONNECTIONS_KEY,
    "/admin/sso/connections",
    (r) => r.connections,
  );
}

function path(id: string, rest = "") {
  return `/admin/sso/connections/${encodeURIComponent(id)}${rest}`;
}

export function useSsoConnectionActions() {
  const queryClient = useQueryClient();
  // Every change answers with the connection; the list is read again so its order and the
  // compatibility settings (`/admin/sso`, which act on the oldest connection) follow.
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY }),
      queryClient.invalidateQueries({ queryKey: ["workspace", "sso"] }),
      queryClient.invalidateQueries({ queryKey: ["workspace", "saml"] }),
    ]);
  return {
    /** The server checks the provider (discovery document or metadata) before saving. 409
     *  `sso_connection_limit` when the workspace or the scope has the most it may have. */
    async create(input: SsoConnectionInput): Promise<SsoConnection> {
      const saved = await apiFetch<SsoConnection>("/admin/sso/connections", {
        method: "POST",
        body: JSON.stringify(input),
      });
      await refresh();
      return saved;
    },
    /** Replaces the settings; protocol, scope and domains stay. Only the owner may turn
     *  `enforced` on. */
    async update(id: string, input: SsoConnectionInput): Promise<SsoConnection> {
      const { scopeType: _type, scopeId: _id, ...rest } = input;
      const saved = await apiFetch<SsoConnection>(path(id), {
        method: "PUT",
        body: JSON.stringify(rest),
      });
      await refresh();
      return saved;
    },
    /** Removes the connection and the identities tied to it; members stay. */
    async remove(id: string) {
      await apiFetch(path(id), { method: "DELETE" });
      await refresh();
    },
    /** 409 `sso_domain_taken` when another connection owns it. */
    async addDomain(id: string, domain: string): Promise<SsoConnection> {
      const saved = await apiFetch<SsoConnection>(path(id, "/domains"), {
        method: "POST",
        body: JSON.stringify({ domain }),
      });
      await refresh();
      return saved;
    },
    async removeDomain(id: string, domain: string) {
      await apiFetch(path(id, `/domains/${encodeURIComponent(domain)}`), { method: "DELETE" });
      await refresh();
    },
    /** 409 `domain_not_verified` while the record is not there yet, `unique_violation` when
     *  another workspace owns the domain. */
    async verifyDomain(id: string, domain: string): Promise<SsoConnection> {
      const saved = await apiFetch<SsoConnection>(
        path(id, `/domains/${encodeURIComponent(domain)}/verify`),
        { method: "POST" },
      );
      await refresh();
      return saved;
    },
    /** Asks the provider what saving would; signs nobody in. */
    test(id: string): Promise<SsoConnectionTest> {
      return apiFetch<SsoConnectionTest>(path(id, "/test"), { method: "POST" });
    },
  };
}
