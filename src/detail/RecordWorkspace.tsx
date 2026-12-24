import { useMemo, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@metap/ui";
import { GeneratedList } from "../list/GeneratedList";
import { useEntityLabels } from "../i18n/useEntityLabels";
import { useNavigationAdapter } from "../navigation/NavigationContext";
import { useEntity } from "../metadata/useEntity";
import { RecordDetail } from "./RecordDetail";

export type WorkspaceTab = {
  key: string;
  label: string;
  content: ReactNode;
};

const OVERVIEW_TAB = "overview";

/**
 * A record and everything hanging off it, behind tabs — the zone-centric layout generalized to any
 * entity. "Overview" is the generic `RecordDetail` (fields, workflow actions, audit); each
 * `relatedViews` entry the entity declares becomes a tab holding a full `GeneratedList` of the
 * related entity filtered to this record (search, pagination, permission-aware buttons included),
 * and `extraTabs` adds app-specific panels. The active tab lives in the URL (`?tab=`), so a tab is
 * linkable and survives reload.
 *
 * Declaring a `RelatedView` on the entity is all an app needs for a new tab; no page code.
 */
export function RecordWorkspace({
  entityName,
  id,
  extraTabs = [],
  hiddenFields,
}: {
  entityName: string;
  id: string;
  extraTabs?: WorkspaceTab[];
  /** Fields that the overview leaves out, as the page shows them in a way of its own. */
  hiddenFields?: string[];
}) {
  const { t } = useTranslation();
  const { relatedViewLabel } = useEntityLabels(entityName);
  const { toNewRecord } = useNavigationAdapter();
  const { data: entity } = useEntity(entityName);
  const [searchParams, setSearchParams] = useSearchParams();

  const relatedTabs = useMemo<WorkspaceTab[]>(
    () =>
      (entity?.relatedViews ?? []).map((view) => ({
        key: view.name,
        label: relatedViewLabel(view.name, view.label),
        content: (
          <GeneratedList
            entityName={view.entity}
            title={relatedViewLabel(view.name, view.label)}
            baseFilters={{ [view.filterField]: id }}
            // The page of the form can fill in the reference to this record from the address.
            newHref={`${toNewRecord(view.entity)}?${new URLSearchParams({ [view.filterField]: id })}`}
          />
        ),
      })),
    [entity, id, relatedViewLabel, toNewRecord],
  );

  const tabs: WorkspaceTab[] = [
    { key: OVERVIEW_TAB, label: t("common.overview"), content: null },
    ...relatedTabs,
    ...extraTabs,
  ];
  const requested = searchParams.get("tab");
  const active = tabs.some((tab) => tab.key === requested) ? (requested as string) : OVERVIEW_TAB;

  return (
    <Tabs
      value={active}
      onValueChange={(next) => {
        // Only `tab` carries over: the other params (q, page, sort, filters) belong to the list on
        // the tab being left, and the next tab's list would otherwise read them as its own.
        const params = new URLSearchParams();
        if (next !== OVERVIEW_TAB) params.set("tab", next);
        setSearchParams(params);
      }}
    >
      <TabsList>
        {tabs.map((tab) => (
          <TabsTrigger key={tab.key} value={tab.key}>
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value={OVERVIEW_TAB}>
        <RecordDetail
          entityName={entityName}
          id={id}
          showRelated={false}
          hiddenFields={hiddenFields}
        />
      </TabsContent>
      {tabs.slice(1).map((tab) => (
        <TabsContent key={tab.key} value={tab.key}>
          {tab.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}
