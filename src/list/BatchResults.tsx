import { SectionCard } from "@metap/ui";
import { useTranslation } from "react-i18next";
import type { BatchResult } from "../hooks/useBatch";
import { useNavigationAdapter } from "../navigation/NavigationContext";

/** The id of an item that is no record yet, such as a line of a text, is something else. */
const RECORD_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** What happened to each of many, see `useBatch`. Those that were refused come first. */
export function BatchResults({ entity, results }: { entity: string; results: BatchResult[] }) {
  const { t } = useTranslation();
  const nav = useNavigationAdapter();
  if (results.length === 0) return null;
  const failed = results.filter((one) => one.failed);
  return (
    <SectionCard title={t("batch.results")}>
      <div role="status">
        <ul className="flex flex-col divide-y divide-border text-sm">
          {[...failed, ...results.filter((one) => !one.failed)].map((one) => (
            <li key={one.id} className="flex items-center justify-between gap-4 py-2">
              {RECORD_ID.test(one.id) ? (
                <nav.Link to={nav.toRecordDetail(entity, one.id)} className="hover:underline">
                  {one.name}
                </nav.Link>
              ) : (
                one.name
              )}
              <span className={one.failed ? "text-destructive" : "text-muted-foreground"}>
                {one.message}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </SectionCard>
  );
}
