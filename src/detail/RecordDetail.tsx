import { useEntity } from "../metadata/useEntity";
import { RecordView, type RecordSlots } from "./RecordView";
import { RelatedRecordsPanel } from "./RelatedRecordsPanel";

/** The page of one record, with a short list of each kind of record that belongs to it. */
export function RecordDetail({
  entityName,
  id,
  showRelated = true,
  overview,
  ...slots
}: RecordSlots & {
  entityName: string;
  id: string;
  /** Set false when the related views are shown elsewhere. */
  showRelated?: boolean;
}) {
  const { data: entity } = useEntity(entityName);
  const relatedViews = showRelated ? (entity?.relatedViews ?? []) : [];
  return (
    <RecordView
      entityName={entityName}
      id={id}
      {...slots}
      overview={
        <>
          {overview}
          {relatedViews.length > 0 ? (
            <RelatedRecordsPanel id={id} relatedViews={relatedViews} />
          ) : null}
        </>
      }
    />
  );
}
