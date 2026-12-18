/**
 * Law L7, enforced before anything is written.
 *
 * A trace stores a secret by its name, never by its value. Two things can
 * still put a value in a file: an explorer or a repair agent that types the
 * value it saw instead of the name of the parameter, and a literal that is
 * a credential nobody declared. This module finds both, with no model and
 * no network: exact values of the declared secret parameters, and a short
 * list of well-known credential shapes.
 *
 * A literal equal to a secret value is replaced by a reference to its
 * parameter, `{ "param": "NAME" }`. A literal that only contains one cannot
 * be split, so it is refused. A problem names where the value is and which
 * parameter or shape it is, never the value itself.
 *
 * Status: draft.
 */
import type { Param } from "../../../spec/schema.ts";

/** A secret value known at this point, and the parameter it belongs to. */
export interface SecretValue {
  readonly name: string;
  readonly value: string;
}

/**
 * A value shorter than this is only refused when a whole literal equals it.
 * Searching for "42" inside every text would refuse traces that hold no secret.
 */
export const MIN_SECRET_SUBSTRING = 4;

/** The secret parameters that have a value, longest value first. */
export function secretValues(params: readonly Param[], values: Readonly<Record<string, string>> | undefined): SecretValue[] {
  if (values === undefined) return [];
  return params
    .filter((param) => param.secret && Object.hasOwn(values, param.name) && values[param.name] !== "")
    .map((param) => ({ name: param.name, value: values[param.name]! }))
    .sort((a, b) => b.value.length - a.value.length);
}

/** Credential shapes that are never a legitimate literal of a trace. */
export const SECRET_SHAPES: readonly { readonly kind: string; readonly pattern: RegExp }[] = [
  { kind: "private key", pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { kind: "GitHub token", pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/ },
  { kind: "Anthropic API key", pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { kind: "OpenAI-style API key", pattern: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/ },
  { kind: "AWS access key id", pattern: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/ },
  { kind: "Slack token", pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { kind: "Google API key", pattern: /\bAIza[A-Za-z0-9_-]{35}/ },
  { kind: "JSON Web Token", pattern: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/ },
];

/** "a GitHub token", "an AWS access key id". */
export function aShape(kind: string): string {
  return `${/^[AEIOU]/i.test(kind) ? "an" : "a"} ${kind}`;
}

/** The kind of credential a text looks like, if any. */
export function secretShapeOf(text: string): string | undefined {
  return SECRET_SHAPES.find((shape) => shape.pattern.test(text))?.kind;
}

export interface SecretFinding {
  /** Where, as a path into the value: `steps.2.action.title`. */
  readonly path: string;
  /** The parameter whose value it is, or the credential shape it has. */
  readonly what: string;
}

export interface Redaction<T> {
  readonly value: T;
  /** Literals that equalled a secret value and now refer to its parameter. */
  readonly redacted: readonly SecretFinding[];
  /** Literals that contain a secret value or have a credential shape. They cannot be redacted. */
  readonly leaks: readonly SecretFinding[];
}

function join(path: string, key: string | number): string {
  return path === "" ? String(key) : `${path}.${key}`;
}

function contains(text: string, secret: SecretValue): boolean {
  return secret.value.length >= MIN_SECRET_SUBSTRING && text.includes(secret.value);
}

/**
 * Replaces each literal equal to a secret value by a reference to its
 * parameter, and lists what cannot be redacted. Object keys are searched
 * too, since a key can carry a value. Returns a copy: the input is kept.
 */
export function redactSecrets<T>(value: T, secrets: readonly SecretValue[], path = ""): Redaction<T> {
  const redacted: SecretFinding[] = [];
  const leaks: SecretFinding[] = [];

  const walk = (node: unknown, at: string): unknown => {
    if (typeof node === "string") {
      const exact = secrets.find((secret) => secret.value === node);
      if (exact) {
        redacted.push({ path: at, what: exact.name });
        return { param: exact.name };
      }
      const inside = secrets.find((secret) => contains(node, secret));
      if (inside) leaks.push({ path: at, what: `the value of ${inside.name}` });
      else {
        const shape = secretShapeOf(node);
        if (shape) leaks.push({ path: at, what: aShape(shape) });
      }
      return node;
    }
    if (Array.isArray(node)) return node.map((entry, index) => walk(entry, join(at, index)));
    if (node !== null && typeof node === "object") {
      const result: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(node)) {
        const inKey = secrets.find((secret) => secret.value === key || contains(key, secret));
        if (inKey) leaks.push({ path: join(at, "(key)"), what: `the value of ${inKey.name}` });
        else if (secretShapeOf(key)) leaks.push({ path: join(at, "(key)"), what: aShape(secretShapeOf(key)!) });
        result[key] = walk(entry, join(at, key));
      }
      return result;
    }
    return node;
  };

  return { value: walk(value, path) as T, redacted, leaks };
}

/** Every secret value or credential shape in a value, with no change made. */
export function findSecrets(value: unknown, secrets: readonly SecretValue[], path = ""): SecretFinding[] {
  const { redacted, leaks } = redactSecrets(value, secrets, path);
  return [...redacted.map((finding) => ({ path: finding.path, what: `the value of ${finding.what}` })), ...leaks];
}

/**
 * Law L7 on what is about to be written: the trace and the compiled file.
 * Returns the problems, empty when there are none. A problem never quotes
 * the value it found.
 */
export function checkNoSecret(trace: unknown, artifactContent: string | undefined, secrets: readonly SecretValue[]): string[] {
  const problems = findSecrets(trace, secrets).map((finding) => `the trace holds ${finding.what} at ${finding.path}`);
  if (artifactContent !== undefined) {
    for (const secret of secrets) {
      if (secret.value.length >= MIN_SECRET_SUBSTRING && artifactContent.includes(secret.value)) {
        problems.push(`the compiled file holds the value of ${secret.name}`);
      }
    }
    artifactContent.split("\n").forEach((line, index) => {
      const shape = secretShapeOf(line);
      if (shape) problems.push(`the compiled file holds ${aShape(shape)} on line ${index + 1}`);
    });
  }
  return problems;
}

/** Thrown when a trace or a compiled file would hold a secret. */
export class SecretError extends Error {
  override name = "SecretError";
  readonly problems: readonly string[];

  constructor(problems: readonly string[]) {
    super(`Law L7: ${problems.join("; ")}. Use a secret parameter, and supply its value at replay time`);
    this.problems = problems;
  }
}
