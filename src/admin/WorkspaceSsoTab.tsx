import { SsoConnectionsPanel } from "./SsoConnectionsPanel";
import type { RoleScope } from "./UserScopedRoles";

/** Single sign-on: the workspace's identity provider connections, OpenID Connect or SAML
 *  (roadmap 133). `scopes` lets a connection belong to one record of a kind of scope. */
export function WorkspaceSsoTab({ scopes }: { scopes?: RoleScope[] }) {
  return <SsoConnectionsPanel scopes={scopes} />;
}
