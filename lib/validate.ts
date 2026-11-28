/**
 * Tiny JSON Schema validator for lib/solver-contract.json, shared by the browser and the
 * /api/solve route. Zero dependencies, no `eval`, safe in both runtimes.
 *
 * Supports the subset the contract uses: $ref (local), type, const, enum, properties,
 * required, additionalProperties, propertyNames, items, min/maxItems, uniqueItems,
 * min/maxLength, pattern, minimum, maximum, exclusiveMinimum, oneOf (+ OpenAPI-style
 * `discriminator` for readable errors).
 *
 * On top of the schema, `validateSolveRequest` runs semantic checks a schema can't express
 * (dates belong to the year, ids are known, no duplicates).
 */
import contract from "./solver-contract.json";
import type { RuleParamsMap, SolveRequest, SolveResponse, ValidationIssue } from "./types";

type JsonType = "object" | "array" | "string" | "number" | "integer" | "boolean" | "null";

interface Schema {
  $ref?: string;
  type?: JsonType | JsonType[];
  const?: unknown;
  enum?: unknown[];
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean | Schema;
  propertyNames?: Schema;
  items?: Schema;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  oneOf?: Schema[];
  discriminator?: { propertyName: string };
  [annotation: string]: unknown;
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; issues: ValidationIssue[] };

const MAX_ISSUES = 25;
const root = contract as unknown as Schema & { $defs: Record<string, Schema> };
const regexCache = new Map<string, RegExp>();

class Collector {
  issues: ValidationIssue[] = [];
  get full() {
    return this.issues.length >= MAX_ISSUES;
  }
  add(path: string, message: string) {
    if (!this.full) this.issues.push({ path: path || "/", message });
  }
}

function typeOf(value: unknown): JsonType {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  return typeof value as JsonType;
}

function matchesType(value: unknown, type: JsonType): boolean {
  const actual = typeOf(value);
  if (type === "number") return actual === "number" || actual === "integer";
  return actual === type;
}

function resolve(ref: string): Schema {
  const name = ref.startsWith("#/$defs/") ? ref.slice("#/$defs/".length) : undefined;
  const schema = name ? root.$defs[name] : undefined;
  if (!schema) throw new Error(`Unresolvable $ref ${ref}`);
  return schema;
}

function regex(pattern: string): RegExp {
  let re = regexCache.get(pattern);
  if (!re) {
    re = new RegExp(pattern, "u");
    regexCache.set(pattern, re);
  }
  return re;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeOf(v) === "object";

function check(schema: Schema, value: unknown, path: string, out: Collector): void {
  if (out.full) return;
  if (schema.$ref) return check(resolve(schema.$ref), value, path, out);

  if ("const" in schema && value !== schema.const) {
    return out.add(path, `must be ${JSON.stringify(schema.const)}`);
  }
  if (schema.enum && !schema.enum.includes(value)) {
    return out.add(path, `must be one of ${schema.enum.map((v) => JSON.stringify(v)).join(", ")}`);
  }
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => matchesType(value, t))) {
      return out.add(path, `must be ${types.join(" or ")}`);
    }
  }

  if (schema.oneOf) checkOneOf(schema, value, path, out);

  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength)
      out.add(path, `must be at least ${schema.minLength} characters`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength)
      out.add(path, `must be at most ${schema.maxLength} characters`);
    if (schema.pattern && !regex(schema.pattern).test(value))
      out.add(path, `must match ${schema.pattern}`);
  }

  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum)
      out.add(path, `must be >= ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum)
      out.add(path, `must be <= ${schema.maximum}`);
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum)
      out.add(path, `must be > ${schema.exclusiveMinimum}`);
    if (!Number.isFinite(value)) out.add(path, "must be a finite number");
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems)
      out.add(path, `must have at least ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems)
      out.add(path, `must have at most ${schema.maxItems} items`);
    if (schema.uniqueItems) {
      const seen = new Set(value.map((v) => JSON.stringify(v)));
      if (seen.size !== value.length) out.add(path, "must not contain duplicates");
    }
    if (schema.items) {
      for (let i = 0; i < value.length && !out.full; i++) {
        check(schema.items, value[i], `${path}/${i}`, out);
      }
    }
  }

  if (isPlainObject(value)) {
    const props = schema.properties ?? {};
    for (const key of schema.required ?? []) {
      if (!(key in value) || value[key] === undefined) out.add(`${path}/${key}`, "is required");
    }
    for (const [key, child] of Object.entries(value)) {
      if (out.full) break;
      if (child === undefined) continue;
      const childPath = `${path}/${escapePointer(key)}`;
      if (schema.propertyNames) check(schema.propertyNames, key, `${childPath} (key)`, out);
      const propSchema = props[key];
      if (propSchema) check(propSchema, child, childPath, out);
      else if (schema.additionalProperties === false) out.add(childPath, "is not allowed");
      else if (typeof schema.additionalProperties === "object")
        check(schema.additionalProperties, child, childPath, out);
    }
  }
}

function checkOneOf(schema: Schema, value: unknown, path: string, out: Collector) {
  const variants = schema.oneOf ?? [];
  const discriminator = schema.discriminator?.propertyName;
  if (discriminator && isPlainObject(value)) {
    const tag = value[discriminator];
    const variant = variants.find((v) => v.properties?.[discriminator]?.const === tag);
    if (!variant) {
      const allowed = variants.map((v) => JSON.stringify(v.properties?.[discriminator]?.const));
      return out.add(`${path}/${discriminator}`, `must be one of ${allowed.join(", ")}`);
    }
    return check(variant, value, path, out);
  }
  const passing = variants.filter((v) => {
    const probe = new Collector();
    check(v, value, path, probe);
    return probe.issues.length === 0;
  }).length;
  if (passing !== 1) out.add(path, `must match exactly one variant (matched ${passing})`);
}

const escapePointer = (key: string) => key.replace(/~/g, "~0").replace(/\//g, "~1");

/** Validate any value against a named `$defs` entry of the contract. */
export function validateDef<T>(
  def: keyof typeof contract.$defs,
  value: unknown,
): ValidationResult<T> {
  const out = new Collector();
  check(resolve(`#/$defs/${def}`), value, "", out);
  return out.issues.length ? { ok: false, issues: out.issues } : { ok: true, value: value as T };
}

/* -------------------------------------------------------------------------- */
/* Semantic checks                                                            */
/* -------------------------------------------------------------------------- */

/** True when `date` is a real calendar date (rejects 2027-02-30). */
export function isRealDate(date: string): boolean {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Schema + semantic validation of a solve request. Use on both sides of the wire. */
export function validateSolveRequest(value: unknown): ValidationResult<SolveRequest> {
  const schemaResult = validateDef<SolveRequest>("SolveRequest", value);
  if (!schemaResult.ok) return schemaResult;
  const req = schemaResult.value;
  const out = new Collector();

  const dayDates = new Set<string>();
  let previous = "";
  req.days.forEach((day, i) => {
    if (!isRealDate(day.date)) out.add(`/days/${i}/date`, "is not a real date");
    if (!day.date.startsWith(`${req.year}-`)) out.add(`/days/${i}/date`, `must be in ${req.year}`);
    if (dayDates.has(day.date)) out.add(`/days/${i}/date`, "is duplicated");
    if (day.date <= previous) out.add(`/days/${i}/date`, "days must be sorted ascending");
    dayDates.add(day.date);
    previous = day.date;
  });

  const memberIds = new Set<string>();
  req.members.forEach((m, i) => {
    if (memberIds.has(m.id)) out.add(`/members/${i}/id`, "is duplicated");
    memberIds.add(m.id);
  });

  for (const [memberId, byDate] of Object.entries(req.availability)) {
    if (!memberIds.has(memberId)) out.add(`/availability/${memberId}`, "unknown member");
    for (const date of Object.keys(byDate)) {
      if (!dayDates.has(date)) out.add(`/availability/${memberId}/${date}`, "date is not in days");
    }
  }

  const ruleIds = new Set<string>();
  req.rules.forEach((rule, i) => {
    if (ruleIds.has(rule.id)) out.add(`/rules/${i}/id`, "is duplicated");
    ruleIds.add(rule.id);
    const referenced: string[] = [];
    if (rule.templateId === "W4") {
      referenced.push(...(rule.params as RuleParamsMap["W4"]).fixedDays.map((f) => f.memberId));
    }
    if (rule.templateId === "P1") {
      const pairs = (rule.params as RuleParamsMap["P1"]).pairs;
      pairs.forEach(([a, b], j) => {
        if (a === b) out.add(`/rules/${i}/params/pairs/${j}`, "a pair needs two different people");
        referenced.push(a, b);
      });
    }
    for (const id of referenced) {
      if (!memberIds.has(id)) out.add(`/rules/${i}/params`, `unknown member ${id}`);
    }
  });

  if (req.previous) {
    for (const date of Object.keys(req.previous)) {
      if (!isRealDate(date)) out.add(`/previous/${date}`, "is not a real date");
    }
  }
  if (req.lockedUntil && !isRealDate(req.lockedUntil))
    out.add("/lockedUntil", "is not a real date");

  return out.issues.length ? { ok: false, issues: out.issues } : { ok: true, value: req };
}

/**
 * Schema validation of a solve response. With `request`, also checks that every assigned
 * member and date exists in the request.
 */
export function validateSolveResponse(
  value: unknown,
  request?: SolveRequest,
): ValidationResult<SolveResponse> {
  const schemaResult = validateDef<SolveResponse>("SolveResponse", value);
  if (!schemaResult.ok || !request) return schemaResult;
  const res = schemaResult.value;
  const out = new Collector();
  const dates = new Set(request.days.map((d) => d.date));
  const members = new Set(request.members.map((m) => m.id));
  for (const [date, ids] of Object.entries(res.assignments)) {
    if (!dates.has(date)) out.add(`/assignments/${date}`, "date is not in the request");
    for (const id of ids)
      if (!members.has(id)) out.add(`/assignments/${date}`, `unknown member ${id}`);
  }
  return out.issues.length ? { ok: false, issues: out.issues } : { ok: true, value: res };
}
