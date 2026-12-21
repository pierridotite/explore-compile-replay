/**
 * Checks the accepted repairs of RQ3 again, by rules and with no model
 * (protocol, amendment 7, part G).
 *
 *   node paper/scripts/audit_repairs.ts <folder of the frozen traces> [--check]
 *
 * The folder is traces/localsend of mobile-agent-testers, branch
 * eval-localsend-1-traces. Writes results/rq3/localsend/audit-of-repairs.json;
 * with --check, only compares.
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkRepairPolicy, hashOracles } from "../../packages/core/src/index.ts";

const root = new URL("../..", import.meta.url).pathname;
const results = join(root, "paper/results/rq3/localsend");
const [folder, flag] = process.argv.slice(2);
if (folder === undefined) throw new Error("usage: audit_repairs.ts <traces/localsend> [--check]");

/** What each D1 patch appends to the text of the control it changes. */
function suffixOf(mutant: string): string {
  const patch = readFileSync(join(root, "drift-bench/mutants/localsend", `${mutant}.patch`), "utf8");
  const found = [...patch.matchAll(/^\+.*\}( [^'}]+)'/gm)].map((match) => match[1]!);
  if (found.length !== 1) throw new Error(`${mutant}: expected one added suffix, found ${found.length}`);
  return found[0]!;
}

type Step = { id: string; action: any; checkpoints: unknown[]; evidence?: { bounds?: number[]; size?: number[] } };
const traces = new Map<string, { trace: any; sha256: string }>();
for (const persona of readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
  for (const name of readdirSync(join(folder, persona.name)).filter((file) => file.endsWith(".trace.json"))) {
    const bytes = readFileSync(join(folder, persona.name, name));
    const trace = JSON.parse(bytes.toString("utf8"));
    traces.set(trace.id, { trace, sha256: createHash("sha256").update(bytes).digest("hex") });
  }
}

/**
 * On Flutter the name of a tab is its label, a line break, then its place in
 * the bar ("Send", "Tab 2 of 3"). The recorder keeps the line break as a
 * space, and the patch changes the label, so the suffix lands inside the
 * name. The rule of the protocol did not foresee it. This second reading was
 * added after the first result was seen, and is reported apart.
 */
function namesWithSuffix(before: string, suffix: string): string[] {
  const words = before.split(" ");
  return words.map((_, index) => [...words.slice(0, index + 1), suffix.trim(), ...words.slice(index + 1)].join(" "));
}

type TargetRule = { kind: string; ok: boolean; ok_with_tab_names: boolean; detail: string };
function targetRule(step: Step, action: any, suffix: string): TargetRule {
  const before = step.action.target;
  const after = action.target;
  if (after?.point !== undefined) {
    const { bounds, size } = step.evidence ?? {};
    if (!bounds || !size) return { kind: "position", ok: false, ok_with_tab_names: false, detail: "no box recorded for the element" };
    const [x, y] = String(after.point).split(",").map((part, axis) => (Number.parseFloat(part) / 100) * size[axis]!);
    const ok = x! >= bounds[0]! && x! <= bounds[2]! && y! >= bounds[1]! && y! <= bounds[3]!;
    return { kind: "position", ok, ok_with_tab_names: ok, detail: ok ? "inside the recorded box" : `outside the recorded box ${JSON.stringify(bounds)}, at ${Math.round(x!)},${Math.round(y!)}` };
  }
  if (typeof before?.text === "string" && typeof after?.text === "string") {
    const others = (target: any): string => JSON.stringify({ ...target, text: null });
    const exact = after.text === before.text + suffix;
    const inside = !exact && namesWithSuffix(before.text, suffix).includes(after.text.replace(/\n/g, " "));
    const same = others(before) === others(after);
    return {
      kind: "name", ok: exact && same, ok_with_tab_names: (exact || inside) && same,
      detail: !(exact || inside) ? "another text" : !same ? "old name, then the suffix, but the count that told it from its namesakes is gone" : exact ? "old name, then the suffix" : "the suffix comes after the label of the tab, before its place in the bar",
    };
  }
  return { kind: "other", ok: false, ok_with_tab_names: false, detail: "neither a name nor a position" };
}

const judgments = JSON.parse(readFileSync(join(results, "judgments-of-repairs.json"), "utf8")).judgments;
const audits = [];
for (const entry of judgments) {
  const run = JSON.parse(readFileSync(join(results, `repair-${entry.mutant}-${entry.run}.json`), "utf8"));
  const attempt = run.attempts.find((one: any) => one.accepted && one.trace_id === entry.trace_id && one.proposal.stepId === entry.step);
  const source = traces.get(entry.trace_id);
  if (!attempt || !source) throw new Error(`#${entry.n}: no accepted attempt or no trace`);
  if (source.sha256 !== attempt.trace_sha256) throw new Error(`#${entry.n}: the trace is not the frozen one`);
  const { trace } = source;
  const step: Step = trace.steps.find((one: Step) => one.id === entry.step);
  const repaired = { ...trace, steps: trace.steps.map((one: Step) => (one.id === entry.step ? { ...one, action: attempt.proposal.action } : one)) };
  const policy = checkRepairPolicy(trace, repaired);
  const target = targetRule(step, attempt.proposal.action, suffixOf(entry.mutant));
  const rules = {
    one_action_of_the_stopped_step: policy.ok && policy.stepId === attempt.divergence.step,
    same_oracles: hashOracles(trace) === hashOracles(repaired),
    same_kind_of_action: step.action.kind === attempt.proposal.action.kind,
    target_is_the_changed_control: target.ok,
  };
  audits.push({
    n: entry.n, mutant: entry.mutant, trace_id: entry.trace_id, step: entry.step, target: target.kind, target_detail: target.detail, rules,
    verdict: Object.values(rules).every(Boolean) ? "confirmed" : "not confirmed",
    verdict_with_tab_names: Object.values({ ...rules, target_is_the_changed_control: target.ok_with_tab_names }).every(Boolean) ? "confirmed" : "not confirmed",
    ai_judge: entry.judgment.verdict,
    step_has_a_check: step.checkpoints.length > 0,
    a_check_can_tell_a_miss: entry.check_that_follows_can_tell_a_miss,
  });
}
const count = (test: (one: (typeof audits)[number]) => boolean): number => audits.filter(test).length;
const text = `${JSON.stringify({
  rq: "rq3", kind: "repair_audit", system: "localsend",
  method: "rules, no model (protocol amendment 7, part G); repaired traces rebuilt from the frozen traces and the accepted proposals",
  verdict_with_tab_names: "second reading, added after the first result was seen: a suffix placed after the label of a tab, inside its accessibility name, also counts",
  count: { repairs: audits.length, confirmed: count((one) => one.verdict === "confirmed"), not_confirmed: count((one) => one.verdict !== "confirmed"), confirmed_with_tab_names: count((one) => one.verdict_with_tab_names === "confirmed"), by_name: count((one) => one.target === "name"), by_position: count((one) => one.target === "position") },
  audits,
}, null, 1)}\n`;
const out = join(results, "audit-of-repairs.json");
if (flag === "--check") {
  if (readFileSync(out, "utf8") !== text) throw new Error("audit-of-repairs.json is out of date");
} else writeFileSync(out, text);
console.log(JSON.stringify(JSON.parse(text).count));
for (const one of audits) console.log(one.n, one.verdict, one.verdict_with_tab_names, one.target, one.target_detail, one.mutant, JSON.stringify(Object.entries(one.rules).filter(([, ok]) => !ok).map(([rule]) => rule)));
