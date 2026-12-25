import { expect, test } from "vitest";
import { waitingItems, type ImportOutcome } from "./useImport";

test("only what is right and not saved yet is waiting", () => {
  const checked = [2, 3, 4, 5, 6].map((row) => ({
    item: { row },
    problems: row === 3 ? ["wrong"] : [],
  }));
  const outcomes = new Map<number, ImportOutcome>([
    [4, { message: "saved" }],
    [5, { message: "the network was away", failed: true }],
    [6, { message: "changed since", failed: true, final: true }],
  ]);
  expect(waitingItems(checked, new Map()).map((one) => one.row)).toEqual([2, 4, 5, 6]);
  expect(waitingItems(checked, outcomes).map((one) => one.row)).toEqual([2, 5]);
});
