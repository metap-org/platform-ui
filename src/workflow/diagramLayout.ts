import type { EntityWorkflow, WorkflowTransition } from "../metadata/types";
import { computeLevels, groupByLevel } from "./layout";

type Point = { x: number; y: number };

export type DiagramNode = { state: string; x: number; y: number };
export type DiagramEdge = {
  /** The same action may leave several states, so it alone does not name an edge. */
  key: string;
  transition: WorkflowTransition;
  points: Point[];
  label: string;
  labelAt: Point;
  labelWidth: number;
};
export type Diagram = {
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  nodeWidth: number;
  nodeHeight: number;
  width: number;
  height: number;
};

const MARGIN = 16;
/** Left of the first state, for the dot where a record starts. */
const START = 28;
const ROW_GAP = 48;
/** Between two lines that run side by side. */
const LANE = 10;
const PORT = 24;
const CHAR = 6.4;

const textWidth = (text: string) => Math.ceil(text.length * CHAR);

/**
 * Where to draw the states and transitions of a workflow. States stand in columns by how many steps
 * they are from the start. Rules that keep it readable:
 *
 * - Between neighboring columns, each transition has a line of its own at the state on the right, and
 *   its label stands on that line. So labels never meet, also when one goes there and one back.
 * - One above the other: a straight line in the gap, with the label next to it.
 * - All others run below the states, each at a height of its own.
 */
export function layoutDiagram(
  workflow: EntityWorkflow,
  stateLabel: (state: string) => string,
  transitionLabel: (action: string, fallback: string) => string,
): Diagram {
  const columns = groupByLevel(computeLevels(workflow));
  const place = new Map<string, { col: number; row: number }>();
  columns.forEach((states, col) => states.forEach((state, row) => place.set(state, { col, row })));

  const all = workflow.transitions
    .filter((one) => place.has(one.from) && place.has(one.to) && one.from !== one.to)
    .map((transition) => {
      const from = place.get(transition.from)!;
      const to = place.get(transition.to)!;
      const label = transitionLabel(transition.action, transition.label);
      return { transition, from, to, label, labelWidth: textWidth(label) + 10 };
    });
  const beside = all.filter((one) => Math.abs(one.from.col - one.to.col) === 1);
  const stacked = all.filter(
    (one) => one.from.col === one.to.col && Math.abs(one.from.row - one.to.row) === 1,
  );
  const around = all.filter((one) => !beside.includes(one) && !stacked.includes(one));

  // The state at the right end of a line between two columns, and the one at its left end.
  const right = (one: (typeof all)[number]) =>
    one.from.col > one.to.col ? one.transition.from : one.transition.to;
  const left = (one: (typeof all)[number]) =>
    one.from.col > one.to.col ? one.transition.to : one.transition.from;
  const mostPorts = Math.max(
    1,
    ...[...place.keys()].flatMap((state) => [
      beside.filter((one) => right(one) === state).length,
      beside.filter((one) => left(one) === state).length,
    ]),
  );

  const nodeWidth = Math.min(
    200,
    Math.max(104, ...[...place.keys()].map((state) => textWidth(stateLabel(state)) + 32)),
  );
  const nodeHeight = Math.max(40, mostPorts * PORT);
  const x: number[] = [];
  let next = MARGIN + START;
  columns.forEach((_, col) => {
    x.push(next);
    const here = beside.filter((one) => Math.min(one.from.col, one.to.col) === col);
    const besideLabels = stacked
      .filter((one) => one.from.col === col)
      .map((one) => one.labelWidth - nodeWidth / 3);
    next +=
      nodeWidth +
      Math.max(
        48,
        24 + here.length * LANE + Math.max(0, ...here.map((one) => one.labelWidth + 24)),
        ...besideLabels,
      );
  });
  const top = (row: number) => MARGIN + row * (nodeHeight + ROW_GAP);
  const rows = Math.max(1, ...columns.map((states) => states.length));
  const bottom = top(rows - 1) + nodeHeight;

  const port = (state: string, group: typeof all, one: (typeof all)[number]) =>
    top(place.get(state)!.row) + (nodeHeight * (group.indexOf(one) + 1)) / (group.length + 1);

  const edges: DiagramEdge[] = [];
  const add = (one: (typeof all)[number], points: Point[], labelAt: Point) =>
    edges.push({
      key: `${one.transition.from}|${one.transition.to}|${one.transition.action}`,
      transition: one.transition,
      points: one.from.col > one.to.col && beside.includes(one) ? points.reverse() : points,
      label: one.label,
      labelAt,
      labelWidth: one.labelWidth,
    });

  columns.forEach((_, col) => {
    const here = beside.filter((one) => Math.min(one.from.col, one.to.col) === col);
    here.forEach((one, index) => {
      const start = x[col]! + nodeWidth;
      const end = x[col + 1]!;
      // Lines that go further down turn first, so that they do not cross the others.
      const byRow = [...here].sort((a, b) => place.get(right(b))!.row - place.get(right(a))!.row);
      const turn = start + 14 + byRow.indexOf(one) * LANE;
      const atRight = here.filter((other) => right(other) === right(one));
      const atLeft = here
        .filter((other) => left(other) === left(one))
        .sort((a, b) => place.get(right(a))!.row - place.get(right(b))!.row);
      const y1 = port(left(one), atLeft, one);
      const y2 = port(right(one), atRight, one);
      const free = start + 14 + here.length * LANE;
      add(
        here[index]!,
        [
          { x: start, y: y1 },
          { x: turn, y: y1 },
          { x: turn, y: y2 },
          { x: end, y: y2 },
        ],
        { x: (free + end - 8) / 2, y: y2 },
      );
    });
  });

  for (const one of stacked) {
    const pair = stacked.filter(
      (other) =>
        other.from.col === one.from.col &&
        Math.min(other.from.row, other.to.row) === Math.min(one.from.row, one.to.row),
    );
    const at = x[one.from.col]! + (nodeWidth * (pair.indexOf(one) + 1)) / (pair.length + 1);
    const down = one.to.row > one.from.row;
    const y1 = top(one.from.row) + (down ? nodeHeight : 0);
    const y2 = top(one.to.row) + (down ? 0 : nodeHeight);
    const toLeft = pair.length > 1 && pair.indexOf(one) === 0;
    add(
      one,
      [
        { x: at, y: y1 },
        { x: at, y: y2 },
      ],
      { x: at + (one.labelWidth / 2 + 4) * (toLeft ? -1 : 1), y: (y1 + y2) / 2 },
    );
  }

  around.forEach((one, index) => {
    const lane = bottom + 22 + index * 24;
    const share = (index + 1) / (around.length + 1);
    const end = (state: string): Point[] => {
      const { col, row } = place.get(state)!;
      if (row === columns[col]!.length - 1) {
        return [{ x: x[col]! + nodeWidth * share, y: top(row) + nodeHeight }];
      }
      const y = top(row) + nodeHeight - 6;
      return [
        { x: x[col]! + nodeWidth, y },
        { x: x[col]! + nodeWidth + 7, y },
      ];
    };
    const start = end(one.transition.from);
    const finish = end(one.transition.to).reverse();
    const a = start.at(-1)!.x;
    const b = finish[0]!.x;
    add(one, [...start, { x: a, y: lane }, { x: b, y: lane }, ...finish], {
      x: (a + b) / 2,
      y: lane,
    });
  });

  return {
    nodes: [...place].map(([state, { col, row }]) => ({ state, x: x[col]!, y: top(row) })),
    edges,
    nodeWidth,
    nodeHeight,
    width: Math.max(
      (x.at(-1) ?? 0) + nodeWidth + MARGIN + (around.length > 0 ? 8 : 0),
      ...edges.map((edge) => edge.labelAt.x + edge.labelWidth / 2 + MARGIN),
    ),
    height: bottom + (around.length > 0 ? 14 + around.length * 24 : 0) + MARGIN,
  };
}

/** A line with round corners through the points. */
export function roundedPath(points: Point[], radius = 6): string {
  const kept = points.filter(
    (point, i) => i === 0 || point.x !== points[i - 1]!.x || point.y !== points[i - 1]!.y,
  );
  let path = `M${kept[0]!.x},${kept[0]!.y}`;
  for (let i = 1; i < kept.length - 1; i++) {
    const [before, at, after] = [kept[i - 1]!, kept[i]!, kept[i + 1]!];
    const toward = (other: Point) => {
      const length = Math.hypot(other.x - at.x, other.y - at.y);
      const part = Math.min(radius, length / 2) / length;
      return `${at.x + (other.x - at.x) * part},${at.y + (other.y - at.y) * part}`;
    };
    path += ` L${toward(before)} Q${at.x},${at.y} ${toward(after)}`;
  }
  const last = kept.at(-1)!;
  return `${path} L${last.x},${last.y}`;
}
