import { useState } from "react";
import { PageHeader, Tabs, TabsContent, TabsList, TabsTrigger } from "@metap/ui";
import { useTranslation } from "react-i18next";
import { AdminOnly } from "../auth/AdminOnly";
import { WorkspaceAuditTab } from "./WorkspaceAuditTab";
import { WorkspaceCredentialsTab } from "./WorkspaceCredentialsTab";
import type { RoleScope } from "./UserScopedRoles";
import { WorkspaceSsoTab } from "./WorkspaceSsoTab";
import { WorkspaceSupportTab } from "./WorkspaceSupportTab";
import { WorkspaceSecurityTab } from "./WorkspaceSecurityTab";
import { WorkspaceServiceAccountsTab } from "./WorkspaceServiceAccountsTab";
import { WorkspaceOwnerTab } from "./WorkspaceOwnerTab";

/**
 * The tenant admin's own workspace (roadmap 115): security settings (M3, M11), service accounts
 * with API keys (M5), credentials (database or secret manager), single sign-on (M7), support access (M10), the audit trail (M9) and the
 * owner (M8). Admin-only, like `UsersAdminPage`. The `tab` the page
 * opens on can be set by the caller (e.g. from the URL). `ssoScopes` are the kinds of scope a
 * single sign-on connection may belong to (usually the product's `roleScopes`).
 */
export type WorkspaceAdminTab =
  "security" | "serviceAccounts" | "credentials" | "sso" | "support" | "audit" | "owner";

export function WorkspaceAdminPage({
  defaultTab = "security",
  ssoScopes,
}: { defaultTab?: WorkspaceAdminTab; ssoScopes?: RoleScope[] } = {}) {
  return (
    <AdminOnly>
      <WorkspaceAdminContent defaultTab={defaultTab} ssoScopes={ssoScopes} />
    </AdminOnly>
  );
}

const TABS: WorkspaceAdminTab[] = [
  "security",
  "serviceAccounts",
  "credentials",
  "sso",
  "support",
  "audit",
  "owner",
];
const TAB_LABEL_KEYS: Record<WorkspaceAdminTab, string> = {
  security: "workspace.tabSecurity",
  serviceAccounts: "workspace.tabServiceAccounts",
  credentials: "workspace.tabCredentials",
  sso: "workspace.tabSso",
  support: "workspace.tabSupport",
  audit: "workspace.tabAudit",
  owner: "workspace.tabOwner",
};

/** `?tab=credentials` opens that section — how other screens link to it. */
function tabFromUrl(): WorkspaceAdminTab | null {
  const requested = new URLSearchParams(window.location.search).get("tab");
  return TABS.find((tab) => tab === requested) ?? null;
}

/** Sections as a side menu on wide screens (six don't fit side by side), a scrolling strip on
 *  narrow ones; the content takes the rest of the width. */
function WorkspaceAdminContent({
  defaultTab,
  ssoScopes,
}: {
  defaultTab: WorkspaceAdminTab;
  ssoScopes?: RoleScope[];
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<WorkspaceAdminTab>(() => tabFromUrl() ?? defaultTab);
  return (
    <div>
      <PageHeader title={t("workspace.title")} description={t("workspace.subtitle")} />
      {/* Narrow screens: a horizontal strip. */}
      <Tabs
        value={tab}
        onValueChange={(v) => setTab(v as WorkspaceAdminTab)}
        className="mb-4 md:hidden"
      >
        <TabsList variant="line" className="overflow-x-auto">
          {TABS.map((key) => (
            <TabsTrigger key={key} value={key}>
              {t(TAB_LABEL_KEYS[key])}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <Tabs
        value={tab}
        onValueChange={(v) => setTab(v as WorkspaceAdminTab)}
        orientation="vertical"
        className="flex gap-6"
      >
        <TabsList className="hidden w-48 shrink-0 md:flex">
          {TABS.map((key) => (
            <TabsTrigger key={key} value={key}>
              {t(TAB_LABEL_KEYS[key])}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="security">
          <WorkspaceSecurityTab />
        </TabsContent>
        <TabsContent value="serviceAccounts">
          <WorkspaceServiceAccountsTab />
        </TabsContent>
        <TabsContent value="credentials">
          <WorkspaceCredentialsTab />
        </TabsContent>
        <TabsContent value="sso">
          <WorkspaceSsoTab scopes={ssoScopes} />
        </TabsContent>
        <TabsContent value="support">
          <WorkspaceSupportTab />
        </TabsContent>
        <TabsContent value="audit">
          <WorkspaceAuditTab />
        </TabsContent>
        <TabsContent value="owner">
          <WorkspaceOwnerTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
