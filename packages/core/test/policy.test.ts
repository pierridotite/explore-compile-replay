import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { checkNoSecret, checkRepairPolicy, diffTraces, formatDiff, hashOracles, redactSecrets, secretShapeOf, secretValues } from "../src/index.ts";

const root = resolve(import.meta.dirname, "..", "..", "..");
const read = (): { steps: { id: string; action: unknown; checkpoints: { id: string; check: unknown }[] }[]; invariants: unknown[]; persona: { goal: string } } =>
  JSON.parse(readFileSync(resolve(root, "packages/adapter-fixture/examples/anna-first-item.trace.json"), "utf8"));

test("diff: changes are named by step id and oracle id, and a moved step reads as a move", () => {
  const before = read();
  const after = read();
  after.steps[2]!.action = { kind: "toggleAt", index: 0 };
  after.steps[0]!.checkpoints[0]!.check = { kind: "count", equals: 2 };
  after.persona.goal = "Something else";
  const changes = diffTraces(before, after);
  assert.deepEqual(changes.map((change) => change.path), ["persona.goal", "steps[s1].checkpoints[one-item].check", "steps[s3].action"]);
  assert.match(formatDiff(changes).join("\n"), /~ steps\[s3\]\.action\n {4}was: \{"kind":"toggle","title":\{"param":"ITEM_TITLE"\}\}\n {4}now: \{"index":0,"kind":"toggleAt"\}/);

  const moved = read();
  moved.steps.reverse();
  assert.deepEqual(diffTraces(before, moved).map((change) => change.path), ["steps (order)"]);
  assert.deepEqual(formatDiff(diffTraces(before, read())), ["no change"]);
});

test("repair policy: one new action for one step passes, anything else is refused", () => {
  const before = read();
  const repaired = read();
  repaired.steps[2]!.action = { kind: "toggleAt", index: 0 };
  assert.deepEqual(checkRepairPolicy(before, repaired), { ok: true, stepId: "s3", problems: [], changes: diffTraces(before, repaired) });

  const weakened = read();
  weakened.steps[2]!.action = { kind: "toggleAt", index: 0 };
  weakened.steps[2]!.checkpoints = [];
  const refused = checkRepairPolicy(before, weakened);
  assert.equal(refused.ok, false);
  assert.match(refused.problems.join("\n"), /a check or a step changed: steps\[s3\]\.checkpoints\[done\]/);

  const noInvariant = read();
  noInvariant.steps[2]!.action = { kind: "toggleAt", index: 0 };
  noInvariant.invariants = [];
  assert.match(checkRepairPolicy(before, noInvariant).problems.join("\n"), /a check or a step changed: invariants\[first-item-kept\]/);

  const two = read();
  two.steps[2]!.action = { kind: "toggleAt", index: 0 };
  two.steps[3]!.action = { kind: "toggleAt", index: 1 };
  assert.match(checkRepairPolicy(before, two).problems.join("\n"), /2 actions changed/);

  const dropped = read();
  dropped.steps.pop();
  assert.match(checkRepairPolicy(before, dropped).problems.join("\n"), /a check or a step changed: steps\[s4\]/);

  const goal = read();
  goal.steps[2]!.action = { kind: "toggleAt", index: 0 };
  goal.persona.goal = "x";
  assert.match(checkRepairPolicy(before, goal).problems.join("\n"), /outside the action of one step: persona\.goal/);
  assert.match(checkRepairPolicy(before, read()).problems.join("\n"), /no action changed/);

  const leaky = read();
  leaky.steps[2]!.action = { kind: "toggle", title: "AKIAABCDEFGHIJKLMNOP" };
  assert.match(checkRepairPolicy(before, leaky).problems.join("\n"), /AWS access key id/);
});

test("oracle hash: the same oracles hash the same, a changed check does not", () => {
  const changedAction = read();
  changedAction.steps[2]!.action = { kind: "toggleAt", index: 0 };
  assert.equal(hashOracles(read() as never), hashOracles(changedAction as never));
  const changedCheck = read();
  changedCheck.steps[0]!.checkpoints[0]!.check = { kind: "count", equals: 2 };
  assert.notEqual(hashOracles(read() as never), hashOracles(changedCheck as never));
});

test("secrets: an exact value becomes its parameter, a value inside a text or a key is a leak, never quoted", () => {
  const secrets = secretValues(
    [
      { name: "PIN", secret: true },
      { name: "PUBLIC", secret: false },
      { name: "EMPTY", secret: true },
    ],
    { PIN: "4821-door", PUBLIC: "Buy bread", EMPTY: "" },
  );
  assert.deepEqual(secrets, [{ name: "PIN", value: "4821-door" }]);

  const result = redactSecrets({ kind: "fill", text: "4821-door", other: ["Buy bread", "code 4821-door"], meta: { "4821-door": 1 } }, secrets);
  assert.deepEqual(result.value, { kind: "fill", text: { param: "PIN" }, other: ["Buy bread", "code 4821-door"], meta: { "4821-door": 1 } });
  assert.deepEqual(result.redacted, [{ path: "text", what: "PIN" }]);
  assert.deepEqual(result.leaks, [
    { path: "other.1", what: "the value of PIN" },
    { path: "meta.(key)", what: "the value of PIN" },
  ]);
  // A short value is redacted when a whole literal equals it, not searched inside texts.
  const short = secretValues([{ name: "N", secret: true }], { N: "42" });
  assert.deepEqual(redactSecrets(["42", "Room 42"], short).leaks, []);
});

test("secrets: known credential shapes are found, ordinary texts are not", () => {
  const shapes: [string, string | undefined][] = [
    [`ghp_${"x".repeat(36)}`, "GitHub token"],
    [`sk-ant-api03-${"y".repeat(30)}`, "Anthropic API key"],
    [`sk-proj-${"z".repeat(30)}`, "OpenAI-style API key"],
    ["AKIAABCDEFGHIJKLMNOP", "AWS access key id"],
    ["-----BEGIN RSA PRIVATE KEY-----", "private key"],
    [`eyJhbGciOiJI.eyJzdWIiOiIx.${"s".repeat(20)}`, "JSON Web Token"],
    ["Send a text message", undefined],
    ["sha256:" + "a".repeat(64), undefined],
  ];
  for (const [text, kind] of shapes) assert.equal(secretShapeOf(text), kind, text);
  const problems = checkNoSecret({ steps: [{ action: { text: "AKIAABCDEFGHIJKLMNOP" } }] }, `line one\ntoken ghp_${"x".repeat(36)}`, []);
  assert.deepEqual(problems, ["the trace holds an AWS access key id at steps.0.action.text", "the compiled file holds a GitHub token on line 2"]);
  assert.equal(problems.join("").includes("AKIAABCDEFGHIJKLMNOP"), false);
});
