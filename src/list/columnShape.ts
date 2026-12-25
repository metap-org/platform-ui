import type { FieldKind } from "../metadata/types";
import type { DataListColumn } from "./DataList";

type Shape = Pick<DataListColumn<unknown>, "minWidth" | "grow" | "align">;

/** How wide a column of a kind is and to which side it stands. Numbers stand to the right, so that
 * their digits are above each other. */
const SHAPES: Record<FieldKind, Shape> = {
  string: { minWidth: 150, grow: 2 },
  reference: { minWidth: 140, grow: 1.5 },
  json: { minWidth: 150, grow: 2 },
  enum: { minWidth: 120, grow: 1 },
  boolean: { minWidth: 90, grow: 0.6 },
  date: { minWidth: 120, grow: 1 },
  datetime: { minWidth: 120, grow: 1 },
  number: { minWidth: 90, grow: 0.7, align: "right" },
  money: { minWidth: 110, grow: 0.8, align: "right" },
  id: { minWidth: 150, grow: 1 },
};

export function columnShape(kind: FieldKind | undefined): Shape {
  return kind ? SHAPES[kind] : {};
}
