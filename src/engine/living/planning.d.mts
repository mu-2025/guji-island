type Amounts = Record<string, number>;
type Action = {
  id: string;
  site: number;
  duration: number;
  remaining?: number;
  favor?: boolean;
  initialTravel?: number;
  require?: Amounts;
  spend?: Amounts;
  give?: Amounts;
};
type Model = { at: number; stock: Amounts; actions: Action[]; capacity?: Amounts };
type Travel = (a: number, b: number, first?: boolean) => number;
export function snapshot(at: number, stock: Amounts, actions: Action[], capacity?: Amounts): Model;
export function attempt(
  current: Model,
  id: string,
  travel: Travel,
): { at: number; stock: Amounts; cost: number } | { reason: string; key?: string };
export function plan(
  current: Model,
  goal: { key: string; minimum: number },
  travel: Travel,
):
  | { status: "ready"; steps: string[]; cost: number; expanded: number }
  | { status: "unavailable" | "depth" | "budget"; expanded: number };
