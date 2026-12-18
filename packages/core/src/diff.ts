/**
 * A readable diff of two versions of a trace, and the repair policy
 * checked on it.
 *
 * A trace file changes in a pull request. A person reviews the change;
 * CI checks that it is a repair and nothing more. Both read the same
 * list of changes, keyed by step id and oracle id rather than by line.
 *
 * Status: draft.
 */
import { createHash } from "node:crypto";
import { canonicalJson, type OraclePlan } from "./index.ts";
import { aShape, secretShapeOf } from "./secrets.ts";

export interface TraceChange {
  /** `steps[s3].action`, `steps[s1].checkpoints[one-item].check`, `invariants[kept]`, `persona.goal`. */
  readonly path: string;
  readonly kind: "added" | "removed" | "changed";
  readonly before?: unknown;
  readonly after?: unknown;
}

/** Fields compared as one value: a change shows the whole action or check, not its parts. */
const WHOLE = new Set(["action", "check", "evidence", "context"]);

type Json = unknown;

function isObject(value: Json): value is Record<string, Json> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** The key that identifies the entries of an array, when they all have a distinct one. */
function keyOf(entries: readonly Json[]): "id" | "name" | undefined {
  for (const key of ["id", "name"] as const) {
    const ids = entries.map((entry) => (isObject(entry) ? entry[key] : undefined));
    if (ids.every((id) => typeof id === "string") && new Set(ids).size === ids.length) return key;
  }
  return undefined;
}

function walk(before: Json, after: Json, path: string, field: string, out: TraceChange[]): void {
  if (canonicalJson(before) === canonicalJson(after)) return;
  if (before === undefined) {
    out.push({ path, kind: "added", after });
    return;
  }
  if (after === undefined) {
    out.push({ path, kind: "removed", before });
    return;
  }
  if (!WHOLE.has(field) && Array.isArray(before) && Array.isArray(after)) {
    const keyBefore = keyOf(before);
    const keyAfter = keyOf(after);
    const key = before.length === 0 ? keyAfter : after.length === 0 ? keyBefore : keyBefore === keyAfter ? keyBefore : undefined;
    if (key !== undefined) {
      const ids = (list: Json[]): string[] => list.map((entry) => (entry as Record<string, string>)[key]!);
      const beforeIds = ids(before);
      const afterIds = ids(after);
      const byId = (list: Json[], id: string): Json => list.find((entry) => (entry as Record<string, string>)[key] === id);
      for (const id of beforeIds) walk(byId(before, id), byId(after, id), `${path}[${id}]`, "", out);
      for (const id of afterIds) if (!beforeIds.includes(id)) walk(undefined, byId(after, id), `${path}[${id}]`, "", out);
      const kept = beforeIds.filter((id) => afterIds.includes(id));
      const keptAfter = afterIds.filter((id) => beforeIds.includes(id));
      if (kept.join("\n") !== keptAfter.join("\n")) out.push({ path: `${path} (order)`, kind: "changed", before: kept, after: keptAfter });
      return;
    }
  }
  if (!WHOLE.has(field) && isObject(before) && isObject(after)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
    for (const key of keys) walk(before[key], after[key], path === "" ? key : `${path}.${key}`, key, out);
    return;
  }
  out.push({ path, kind: "changed", before, after });
}

/**
 * What changed between two versions of a trace. Arrays of steps, oracles
 * and parameters are matched by id (or name), so a moved step reads as a
 * move, not as every line after it.
 */
export function diffTraces(before: unknown, after: unknown): TraceChange[] {
  const out: TraceChange[] = [];
  walk(before, after, "", "", out);
  return out;
}

/** A value on one line, at most `max` characters, with a credential shape shown by its kind only. */
export function showValue(value: unknown, max = 160): string {
  const text = canonicalJson(value) ?? "undefined";
  const shape = secretShapeOf(text);
  if (shape) return `[hidden: looks like ${aShape(shape)}]`;
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

/** The diff as plain lines, for a terminal or a pull request comment. */
export function formatDiff(changes: readonly TraceChange[]): string[] {
  if (changes.length === 0) return ["no change"];
  return changes.map((change) => {
    if (change.kind === "added") return `+ ${change.path}: ${showValue(change.after)}`;
    if (change.kind === "removed") return `- ${change.path}: ${showValue(change.before)}`;
    return `~ ${change.path}\n    was: ${showValue(change.before)}\n    now: ${showValue(change.after)}`;
  });
}

/**
 * SHA-256 of every oracle of a trace, with the step it belongs to: the
 * checks a repair must leave as they are (law L6).
 */
export function hashOracles(trace: OraclePlan & { readonly steps: readonly { readonly checkpoints: readonly unknown[] }[]; readonly invariants: readonly unknown[] }): string {
  const plan = {
    invariants: trace.invariants,
    checkpoints: trace.steps.map((step) => ({ step: step.id, oracles: step.checkpoints })),
  };
  return createHash("sha256").update(canonicalJson(plan)).digest("hex");
}

export interface RepairPolicyCheck {
  /** True when the change is one new action for one step, and nothing else. */
  readonly ok: boolean;
  /** The step whose action changed, when exactly one did. */
  readonly stepId?: string;
  readonly problems: readonly string[];
  readonly changes: readonly TraceChange[];
}

function touchesOracle(path: string): boolean {
  return path.startsWith("invariants") || /^steps\[[^\]]*\]\.checkpoints/.test(path) || /^steps\[[^\]]*\]$/.test(path);
}

/**
 * The repair policy, checked on two versions of a trace file:
 * - exactly one step has a new action;
 * - no oracle is added, removed or changed, and no step either;
 * - nothing else changes: persona, parameters, intents, evidence, provenance;
 * - the new action holds no credential shape.
 * `ecr repair` writes only changes that pass. `ecr diff --repair` checks
 * the same thing on a pull request, whoever wrote the change.
 */
export function checkRepairPolicy(before: unknown, after: unknown): RepairPolicyCheck {
  const changes = diffTraces(before, after);
  const problems: string[] = [];
  const actions = changes.filter((change) => /^steps\[[^\]]*\]\.action$/.test(change.path) && change.kind === "changed");
  for (const change of changes) {
    if (actions.includes(change)) continue;
    problems.push(touchesOracle(change.path) ? `a check or a step changed: ${change.path}` : `a change outside the action of one step: ${change.path}`);
  }
  if (actions.length === 0) problems.push("no action changed: this is not a repair");
  if (actions.length > 1) problems.push(`${actions.length} actions changed: a repair gives a new action to one step`);
  for (const change of actions) {
    const shape = secretShapeOf(canonicalJson(change.after));
    if (shape) problems.push(`the new action of ${change.path} looks like it holds ${aShape(shape)}`);
  }
  const stepId = actions.length === 1 ? /^steps\[(.*)\]\.action$/.exec(actions[0]!.path)?.[1] : undefined;
  return { ok: problems.length === 0, ...(stepId === undefined ? {} : { stepId }), problems, changes };
}
