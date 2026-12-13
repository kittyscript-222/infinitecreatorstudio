import type { Shot } from "./rough-cut";
type Plan = { timing: string; script: string; message: string };
export type Cut = { shots: Shot[]; selected: number; plan?: Plan };
export type History = {
  past: Cut[];
  current: Cut;
  future: Cut[];
  dragging?: boolean;
};
export function historyFor(shots: Shot[]): History {
  return { past: [], current: { shots, selected: 0 }, future: [] };
}
export function cutDuration(shots: Shot[]) {
  return Math.round(shots.reduce((sum, s) => sum + s.length, 0) * 1e6) / 1e6;
}

// Lay out the original files once, in input order, within the reel limit.
export function inOrder(durations: number[]): Shot[] {
  const shots: Shot[] = [];
  let left = 60;
  for (const [source, duration] of durations.entries()) {
    if (left < 0.25) break;
    if (!Number.isFinite(duration) || duration < 0.5)
      throw Error("Invalid clip duration");
    const length = Math.min(left, duration);
    shots.push({ source, start: 0, length, beat: source % 5 });
    left -= length;
  }
  return shots;
}

type Action =
  | { type: "load" | "rebuild"; shots: Shot[]; plan: Plan }
  | { type: "select"; index: number }
  | {
      type: "change";
      patch: Partial<Pick<Shot, "source" | "start">>;
      drag?: boolean;
    }
  | { type: "move"; from: number; to: number }
  | { type: "delete" | "duplicate" }
  | { type: "order"; durations: number[] }
  | { type: "split"; at: number; keep?: "before" | "after" }
  | { type: "undo" | "redo" | "release" }
  | { type: "swap"; index: number; durations: number[] };

export function history(state: History, action: Action): History {
  const { past, current, future } = state;
  const { shots, selected } = current;
  const shot = shots[selected];
  function record(next: Cut, dragging = false): History {
    return {
      past: dragging && state.dragging ? past : [...past.slice(-39), current],
      current: { ...current, ...next },
      future: [],
      dragging,
    };
  }
  switch (action.type) {
    case "load":
      return {
        past: [],
        current: { shots: action.shots, selected: 0, plan: action.plan },
        future: [],
      };
    case "rebuild":
      return record({ shots: action.shots, selected: 0, plan: action.plan });
    case "select":
      return shots[action.index]
        ? {
            ...state,
            current: { ...current, selected: action.index },
            dragging: false,
          }
        : state;
    case "release":
      return { ...state, dragging: false };
    case "undo":
      return past.length
        ? {
            past: past.slice(0, -1),
            current: past[past.length - 1],
            future: [current, ...future],
          }
        : state;
    case "redo":
      return future.length
        ? {
            past: [...past, current],
            current: future[0],
            future: future.slice(1),
          }
        : state;
    case "change":
      return record(
        {
          shots: shots.map((s, i) =>
            i === selected
              ? { ...s, ...action.patch, direction: undefined }
              : s,
          ),
          selected,
        },
        action.drag,
      );
    case "order": {
      if (!action.durations.length || action.durations.length > 10)
        return state;
      return record({
        shots: inOrder(action.durations),
        selected: 0,
        plan: current.plan && {
          ...current.plan,
          script: "",
          message: "Using file order.",
        },
      });
    }
    case "move": {
      const { from, to } = action;
      if (!shots[from] || !shots[to] || from === to) return state;
      const next = shots.slice();
      next.splice(to, 0, ...next.splice(from, 1));
      return record({ shots: next, selected: to });
    }
    case "delete": {
      const next = shots.filter((_, i) => i !== selected);
      if (!shot || cutDuration(next) < 0.25) return state;
      return record({
        shots: next,
        selected: Math.min(selected, next.length - 1),
      });
    }
    case "duplicate": {
      if (
        !shot ||
        shots.length >= 256 ||
        cutDuration(shots) + shot.length > 60.0000001
      )
        return state;
      const next = shots.slice();
      next.splice(selected + 1, 0, { ...shot });
      return record({ shots: next, selected: selected + 1 });
    }
    case "split": {
      const at = action.at;
      if (
        !shot ||
        !Number.isFinite(at) ||
        at < 0.25 ||
        shot.length - at < 0.25 ||
        (!action.keep && shots.length >= 256)
      )
        return state;
      const next = shots.slice();
      next.splice(
        selected,
        1,
        { ...shot, length: at },
        {
          ...shot,
          start: shot.start + at,
          length: shot.length - at,
          direction: undefined,
        },
      );
      if (action.keep) {
        next.splice(action.keep === "before" ? selected + 1 : selected, 1);
        return record({ shots: next, selected });
      }
      return record({ shots: next, selected: selected + 1 });
    }
    case "swap": {
      const durations = action.durations;
      const other = shots[action.index];
      if (
        !other ||
        !shot ||
        other === shot ||
        durations[other.source] < shot.length ||
        durations[shot.source] < other.length
      )
        return state;
      const next = shots.slice();
      // Exchange footage without moving the caption boundaries.
      function fill(slot: Shot, source: Shot): Shot {
        return {
          ...slot,
          source: source.source,
          start: Math.min(source.start, durations[source.source] - slot.length),
          direction: undefined,
        };
      }
      next[selected] = fill(shot, other);
      next[action.index] = fill(other, shot);
      return record({ shots: next, selected: action.index });
    }
  }
}
