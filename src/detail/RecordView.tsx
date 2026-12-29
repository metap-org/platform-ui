import {
  Alert,
  Button,
  buttonVariants,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  IconButton,
  PageHeader,
  SectionCard,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@metap/ui";
import { useCallback, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../api/client";
import { ApiErrorMessage } from "../api/ApiErrorMessage";
import { ReferencedByErrorMessage } from "../api/ReferencedByErrorMessage";
import { deleteRecord, useInvalidateRecords, useRecord } from "../api/records";
import { FieldValue } from "../field/FieldValue";
import { useEntityLabels } from "../i18n/useEntityLabels";
import { useLocale } from "../i18n/LocaleProvider";
import { formatDateTime } from "../lib/dates";
import { getFieldLayoutHint } from "../metadata/entityLayout";
import { currencyField, nameField, splitFields } from "../metadata/fieldRoles";
import type { EntityField } from "../metadata/types";
import { useEntity } from "../metadata/useEntity";
import { BackLink } from "../navigation/BackLink";
import { useNavigationAdapter } from "../navigation/NavigationContext";
import { useConfirm } from "../shell/useConfirm";
import { TransitionButtons } from "../workflow/TransitionButtons";
import { useTransitions } from "../workflow/useTransitions";
import { WorkflowStepper } from "../workflow/WorkflowStepper";
import { WorkflowVisualizeDialog } from "../workflow/WorkflowVisualizeDialog";
import { AuditTrail } from "./AuditTrail";
import { WorkflowHistory } from "./WorkflowHistory";

export type WorkspaceTab = {
  key: string;
  label: string;
  content: ReactNode;
};

/** What a page of an app can add to the page of a record. */
export type RecordSlots = {
  /** Fields that the page shows in a way of its own. */
  hiddenFields?: string[];
  /** Below the details on the overview. */
  overview?: ReactNode;
  /** Below the properties, at the side of the overview. */
  aside?: ReactNode;
  /** Before the buttons at the right of the title. */
  actions?: ReactNode;
};

export const OVERVIEW_TAB = "overview";

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * The page of a record. From the top: where it belongs, its name and status, what one can do with it;
 * then tabs. The overview has what the record says at the left, and at the side its status and what
 * puts it in its place. `RecordDetail` and `RecordWorkspace` are this with other tabs.
 */
export function RecordView({
  entityName,
  id,
  tabs = [],
  tab,
  onTabChange,
  hiddenFields,
  overview,
  aside: extraAside,
  actions,
}: RecordSlots & {
  entityName: string;
  id: string;
  /** Between the overview and the history. */
  tabs?: WorkspaceTab[];
  /** The one that is open, for a page that keeps it in its address. */
  tab?: string | null;
  onTabChange?: (tab: string) => void;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { confirm, confirmDialog } = useConfirm();
  const { entityLabel, listLabel, fieldLabel, transitionLabel, valueLabel } =
    useEntityLabels(entityName);
  const nav = useNavigationAdapter();
  const invalidateRecords = useInvalidateRecords();
  const [ownTab, setOwnTab] = useState(OVERVIEW_TAB);
  const [deleteError, setDeleteError] = useState<Error | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { data: entity, isLoading: entityLoading, error: entityError } = useEntity(entityName);
  const {
    data: record,
    isLoading: recordLoading,
    error: recordError,
    refetch,
  } = useRecord(entityName, id);
  const workflow = entity?.workflow ?? undefined;
  const stateField = workflow?.stateField ?? "";
  const state = text(record?.data[stateField]);
  const stateLabel = useCallback(
    (value: string) => valueLabel(stateField, value),
    [valueLabel, stateField],
  );
  const {
    error: transitionError,
    run,
    ...transitions
  } = useTransitions({
    entityName,
    recordId: id,
    version: record?.version ?? 0,
    workflow,
    currentState: state,
    capabilities: record?.capabilities,
    onTransitioned: () => void refetch(),
  });

  if (entityLoading || recordLoading) return <Spinner />;
  if (entityError || recordError) return <ApiErrorMessage error={entityError ?? recordError} />;
  if (!entity || !record) return <div>{t("common.notFound")}</div>;

  async function handleDelete(version: number) {
    if (!(await confirm(t("common.deleteConfirm")))) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      await deleteRecord(entityName, id, version);
      invalidateRecords();
      nav.navigate(nav.toRecordList(entityName));
    } catch (error) {
      setDeleteError(error instanceof Error ? error : new Error(t("common.somethingWentWrong")));
      setDeleting(false);
    }
  }

  const { canUpdate, canDelete } = record.capabilities;
  const name = nameField(entity);
  const title = (name && text(record.data[name.name])) || record.code || entityLabel(entity.label);
  const status = entity.fields.find((field) => field.name === stateField);
  const currency = currencyField(entity);
  const currencyCode = currency ? text(record.data[currency.name]) || undefined : undefined;
  // The title and the badge next to it say these already.
  const { main, aside } = splitFields(
    entity.fields.filter(
      (field) =>
        field.kind !== "id" &&
        field.name !== stateField &&
        !(field === name && title === record.data[field.name]) &&
        !hiddenFields?.includes(field.name),
    ),
  );
  const tones = entity.fieldDisplayHints?.find((hint) => hint.field === stateField)?.enumTones;
  // The one step that brings a record forward is the main button. Others, such as to stop it, are not.
  const primary = transitions.availableTransitions.find(
    (one) => tones?.[one.to] === "success" && tones[state] !== "success",
  )?.action;

  const value = (field: EntityField) => (
    <FieldValue
      field={field}
      value={record.data[field.name]}
      entityName={entityName}
      fieldDisplayHints={entity.fieldDisplayHints}
      currency={currencyCode}
    />
  );
  const property = (key: string, label: string, content: ReactNode) => (
    <div key={key} className="flex items-baseline justify-between gap-4 text-sm">
      <dt className="max-w-[65%] shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right text-foreground">{content}</dd>
    </div>
  );

  const overviewContent = (
    <div className="grid items-start gap-4 lg:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
        {main.length > 0 ? (
          <SectionCard title={t("common.details")}>
            <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
              {main.map((field) => (
                <div
                  key={field.name}
                  className={
                    getFieldLayoutHint(entityName, field.name, field.kind).span === 2
                      ? "min-w-0 sm:col-span-2"
                      : "min-w-0"
                  }
                >
                  <dt className="text-xs text-muted-foreground">
                    {fieldLabel(field.name, field.label)}
                  </dt>
                  <dd className="mt-0.5 break-words text-sm text-foreground">{value(field)}</dd>
                </div>
              ))}
            </dl>
          </SectionCard>
        ) : null}
        {overview}
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        {workflow ? (
          <SectionCard
            title={t("common.status")}
            actions={
              <WorkflowVisualizeDialog
                {...transitions}
                label={t("workflow.visualize")}
                title={t("workflow.title")}
                workflow={workflow}
                currentState={state}
                onTransition={(action) => void run(action)}
                transitionLabel={transitionLabel}
                stateLabel={stateLabel}
                showActions={false}
                trigger={
                  <Button variant="link" size="sm" className="h-auto p-0">
                    {t("workflow.visualize")}
                  </Button>
                }
              />
            }
          >
            <WorkflowStepper workflow={workflow} currentState={state} valueLabel={stateLabel} />
          </SectionCard>
        ) : null}
        <SectionCard title={t("common.properties")}>
          <dl className="flex flex-col gap-2.5">
            {aside.map((field) =>
              property(field.name, fieldLabel(field.name, field.label), value(field)),
            )}
            {property("created", t("common.created"), formatDateTime(record.createdAt, locale))}
            {property("updated", t("common.updated"), formatDateTime(record.updatedAt, locale))}
          </dl>
        </SectionCard>
        {extraAside}
      </div>
    </div>
  );

  const allTabs: WorkspaceTab[] = [
    { key: OVERVIEW_TAB, label: t("common.overview"), content: overviewContent },
    ...tabs,
  ];
  if (workflow) {
    allTabs.push({
      key: "history",
      label: t("detail.tabHistory"),
      content: (
        <Card className="p-4">
          <WorkflowHistory entityName={entityName} recordId={id} workflow={workflow} />
        </Card>
      ),
    });
  }
  if (entity.audit?.enabled) {
    allTabs.push({
      key: "audit",
      label: t("detail.tabAudit"),
      content: (
        <Card className="p-4">
          <AuditTrail entityName={entityName} recordId={id} />
        </Card>
      ),
    });
  }
  const wanted = onTabChange ? tab : ownTab;
  const active = allTabs.find((one) => one.key === wanted)?.key ?? OVERVIEW_TAB;

  return (
    <div>
      <PageHeader
        back={
          <BackLink to={nav.toRecordList(entityName)}>
            {listLabel(entity.listViews[0]?.label ?? entity.label)}
          </BackLink>
        }
        title={title}
        status={status ? value(status) : null}
        actions={
          <>
            {actions}
            {canUpdate ? (
              <nav.Link
                to={nav.toEditRecord(entityName, id)}
                className={buttonVariants({ variant: "outline" })}
              >
                {t("common.edit")}
              </nav.Link>
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span>
                    <Button variant="outline" disabled>
                      {t("common.edit")}
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>{t("common.noPermissionEdit")}</TooltipContent>
              </Tooltip>
            )}
            {workflow ? (
              <TransitionButtons
                {...transitions}
                onTransition={(action) => void run(action)}
                transitionLabel={transitionLabel}
                stateLabel={stateLabel}
                primary={primary}
                hideEmpty
              />
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton
                  variant="ghost"
                  aria-label={t("common.moreActions")}
                  title={t("common.moreActions")}
                  disabled={deleting}
                  icon={<MoreIcon />}
                />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {/* Only `false` disables: an older server does not say. */}
                <DropdownMenuItem
                  className="text-destructive-ink focus:text-destructive-ink"
                  disabled={canDelete === false}
                  title={canDelete === false ? t("common.noPermissionDelete") : undefined}
                  onSelect={() => void handleDelete(record.version)}
                >
                  {t("common.delete")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />
      {transitionError ? (
        <Alert variant="destructive" className="mb-4">
          {transitionError}
        </Alert>
      ) : null}
      {deleteError ? (
        <Alert variant="destructive" className="mb-4 flex items-start justify-between gap-2">
          {deleteError instanceof ApiError &&
          deleteError.code === "record_referenced" &&
          deleteError.fieldErrors ? (
            <ReferencedByErrorMessage fieldErrors={deleteError.fieldErrors} />
          ) : (
            <span>{deleteError.message}</span>
          )}
          <Button variant="ghost" size="sm" onClick={() => setDeleteError(null)}>
            {t("common.dismiss")}
          </Button>
        </Alert>
      ) : null}
      {allTabs.length === 1 ? (
        overviewContent
      ) : (
        <Tabs value={active} onValueChange={onTabChange ?? setOwnTab}>
          <TabsList variant="line">
            {allTabs.map((one) => (
              <TabsTrigger key={one.key} value={one.key}>
                {one.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {allTabs.map((one) => (
            <TabsContent key={one.key} value={one.key} className="mt-4">
              {one.content}
            </TabsContent>
          ))}
        </Tabs>
      )}
      {confirmDialog}
    </div>
  );
}

function MoreIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden className="h-4 w-4">
      <circle cx="4" cy="10" r="1.6" />
      <circle cx="10" cy="10" r="1.6" />
      <circle cx="16" cy="10" r="1.6" />
    </svg>
  );
}
