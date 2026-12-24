import { useMemo, useState } from "react";
import { Badge, Button, Select, Sheet, SheetContent, SheetHeader, SheetTitle } from "@metap/ui";
import { useTranslation } from "react-i18next";
import { AdminOnly } from "../auth/AdminOnly";
import { useCurrentUser } from "../auth/useCurrentUser";
import { relativeTime } from "../lib/dates";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { DataList, type DataListColumn } from "../list/DataList";
import {
  useRoles,
  useUsers,
  roleDisplayName,
  type AdminUserRow,
  type UserStatus,
} from "./userAdminApi";
import { CreateUserDialog } from "./CreateUserDialog";
import { UserDetail } from "./UserDetail";
import type { RoleScope } from "./UserScopedRoles";
import { statusVariant, Initials } from "./userAdminShared";

const ALL = "all";
const DEFAULT_PAGE_SIZE = 25;
/** `ListUsers` caps a page at 200 (`identity.MaxListLimit`). */
const PAGE_SIZE_OPTIONS = [10, 25, 50, 100, 200];
const STATUSES: UserStatus[] = ["active", "disabled", "invited"];
/** The user cell: initials, name or email, "(you)", an SSO badge, and the email under a name. */
function UserCell({ user, selfId }: { user: AdminUserRow; selfId: string | null }) {
  const { t } = useTranslation();
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Initials text={user.displayName || user.email} />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 truncate text-sm font-medium">
          {user.displayName || user.email}
          {user.id === selfId ? (
            <span className="text-xs font-normal text-muted-foreground">
              ({t("admin.users.you")})
            </span>
          ) : null}
          {user.isOwner ? (
            <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-normal">
              {t("admin.users.owner")}
            </Badge>
          ) : null}
          {user.authProvider !== "local" ? (
            <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-normal">
              {t("admin.users.sso")}
            </Badge>
          ) : null}
        </div>
        {user.displayName ? (
          <div className="truncate text-xs text-muted-foreground">{user.email}</div>
        ) : null}
      </div>
    </div>
  );
}

function UsersAdminPageContent({
  accountSecurityHref,
  roleScopes,
}: {
  accountSecurityHref: string | null;
  roleScopes?: RoleScope[];
}) {
  const { t, i18n } = useTranslation();
  const { data: me } = useCurrentUser();
  const { data: roles } = useRoles();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<string>(ALL);
  const [role, setRole] = useState<string>(ALL);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [creating, setCreating] = useState(false);
  const [openUser, setOpenUser] = useState<string | null>(null);
  const debouncedSearch = useDebouncedValue(search.trim(), 250);

  const query = useMemo(
    () => ({
      search: debouncedSearch || undefined,
      status: status === ALL ? undefined : (status as UserStatus),
      role: role === ALL ? undefined : role,
      offset: (page - 1) * pageSize,
      limit: pageSize,
    }),
    [debouncedSearch, status, role, page, pageSize],
  );
  const { data, isLoading, isFetching, error, refetch } = useUsers(query);
  const selfId = me?.userId ?? null;
  const users = data?.users ?? [];

  const columns: DataListColumn<AdminUserRow>[] = [
    {
      key: "user",
      header: t("admin.users.colUser"),
      required: true,
      cell: (user) => <UserCell user={user} selfId={selfId} />,
    },
    {
      key: "roles",
      header: t("admin.users.colRoles"),
      filter: (
        <Select
          className="h-8 px-2 text-xs"
          aria-label={t("admin.users.colRoles")}
          value={role}
          options={[
            { value: ALL, label: t("admin.users.allRoles") },
            ...(roles ?? []).map((r) => ({
              value: r.name,
              label: `${roleDisplayName(r)} (${r.userCount})`,
            })),
          ]}
          onValueChange={(value) => {
            setRole(value);
            setPage(1);
          }}
        />
      ),
      cell: (user) => (
        <div className="flex flex-wrap gap-1">
          {user.roles.map((r) => (
            <Badge key={r} variant="outline" className="font-normal">
              {r}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: "status",
      header: t("admin.users.colStatus"),
      width: "11rem",
      filter: (
        <Select
          className="h-8 px-2 text-xs"
          aria-label={t("admin.users.colStatus")}
          value={status}
          options={[
            { value: ALL, label: t("admin.users.allStatuses") },
            ...STATUSES.map((s) => ({ value: s, label: t(`admin.users.status_${s}`) })),
          ]}
          onValueChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        />
      ),
      cell: (user) => (
        <Badge variant={statusVariant(user.status)}>{t(`admin.users.status_${user.status}`)}</Badge>
      ),
    },
    {
      key: "lastLogin",
      header: t("admin.users.colLastLogin"),
      width: "11rem",
      cell: (user) => (
        <span className="text-muted-foreground" title={user.lastLoginAt ?? undefined}>
          {user.lastLoginAt
            ? relativeTime(user.lastLoginAt, i18n.language)
            : t("admin.users.neverSignedIn")}
        </span>
      ),
    },
  ];

  return (
    <>
      <DataList
        title={t("admin.users.title")}
        rows={users}
        getRowId={(user) => user.id}
        columns={columns}
        loading={isLoading}
        error={error}
        emptyText={t("admin.users.empty")}
        search={{
          value: search,
          placeholder: t("admin.users.searchPlaceholder"),
          onChange: (value) => {
            setSearch(value);
            setPage(1);
          },
        }}
        filtersActive={status !== ALL || role !== ALL}
        onRefresh={() => void refetch()}
        refreshing={isFetching}
        columnVisibilityKey="platform-ui.list.hiddenColumns.admin.users"
        onRowClick={(user) => setOpenUser(user.id)}
        toolbar={<Button onClick={() => setCreating(true)}>{t("admin.users.add")}</Button>}
        paging={{
          page,
          pageSize,
          total: data?.total ?? null,
          onPageChange: setPage,
          pageSizeOptions: PAGE_SIZE_OPTIONS,
          onPageSizeChange: (size) => {
            setPageSize(size);
            setPage(1);
          },
        }}
      />

      <CreateUserDialog open={creating} onOpenChange={setCreating} />
      <Sheet open={openUser !== null} onOpenChange={(open) => !open && setOpenUser(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader className="sr-only">
            <SheetTitle>{t("admin.users.detailTitle")}</SheetTitle>
          </SheetHeader>
          {openUser ? (
            <UserDetail
              userId={openUser}
              selfId={selfId}
              onClose={() => setOpenUser(null)}
              accountSecurityHref={accountSecurityHref}
              roleScopes={roleScopes}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}

/** Self-gated on the `admin` role rather than trusting every consumer to gate the route: the
 * content below calls admin-only routes from its very first render, so an ungated
 * non-admin would otherwise watch the page assemble itself and then fill with 403 alerts.
 * `AdminOnly` keeps that body unmounted entirely until roles resolve and pass. */
export function UsersAdminPage({
  accountSecurityHref = "/account/security",
  roleScopes,
}: {
  /** Where "your own security" points from your own row (the shell's account security page);
   *  `null` hides the link. */
  accountSecurityHref?: string | null;
  /** The scopes a role can be limited to, such as a store; each adds a section to a member. */
  roleScopes?: RoleScope[];
} = {}) {
  return (
    <AdminOnly>
      <UsersAdminPageContent accountSecurityHref={accountSecurityHref} roleScopes={roleScopes} />
    </AdminOnly>
  );
}
