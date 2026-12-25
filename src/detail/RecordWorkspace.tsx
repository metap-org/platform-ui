import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useEntityLabels } from "../i18n/useEntityLabels";
import { GeneratedList } from "../list/GeneratedList";
import { useEntity } from "../metadata/useEntity";
import { useNavigationAdapter } from "../navigation/NavigationContext";
import { OVERVIEW_TAB, RecordView, type RecordSlots, type WorkspaceTab } from "./RecordView";

export type { WorkspaceTab };

/**
 * A record and everything that hangs off it. Each `relatedViews` entry of the entity is a tab with
 * the full `GeneratedList` of the related records (search, pages, buttons by permission), and
 * `extraTabs` adds those of an app. The open tab is in the address (`?tab=`), so one can link to it.
 *
 * Declaring a `RelatedView` on the entity is all an app needs for a new tab; no page code.
 */
export function RecordWorkspace({
  entityName,
  id,
  extraTabs = [],
  ...slots
}: RecordSlots & {
  entityName: string;
  id: string;
  extraTabs?: WorkspaceTab[];
}) {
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
            embedded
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

  return (
    <RecordView
      entityName={entityName}
      id={id}
      {...slots}
      tabs={[...relatedTabs, ...extraTabs]}
      tab={searchParams.get("tab")}
      onTabChange={(next) => {
        // Only `tab` carries over: the other params (q, page, sort, filters) belong to the list on
        // the tab being left, and the next tab's list would otherwise read them as its own.
        const params = new URLSearchParams();
        if (next !== OVERVIEW_TAB) params.set("tab", next);
        setSearchParams(params);
      }}
    />
  );
}
