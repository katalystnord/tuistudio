// The `.tui` v1 model: the component catalogue, the JSON Schema, lint, and
// lossless load and save. Ported from the Rust rewrite's core (tuistudio-rs,
// crates/core/src/{catalog,schema,lint,model}.rs). It draws nothing and runs
// in Node as well as in the browser (the tests run it there), so the CLI and
// the MCP server can use it.

export {
  ANSI_NAMES,
  COMMON_PROPS,
  COMPONENTS,
  EVENTS,
  ITEM_KEYS,
  LAYOUT_FIELDS,
  STYLE_FIELDS,
  THEME_LIST,
  component,
} from './catalog';
export type { Component, Defaults, Field, Kind } from './catalog';
export { HANDLER_PATTERN, SCHEMA_ID, schema } from './schema';
export { editDistance, formatProblem, isIdentifier, lint, suggest, summary } from './lint';
export type { Problem, Severity } from './lint';
export { designForSave, parseDesign, serializeDesign } from './file';
export type { TuiFile } from './file';
export { loadTui } from './load';
export {
  EditError,
  Ids,
  apply,
  isoFromUnixMillis,
  newDesign,
  nowIso,
  opsFromValue,
  parseOps,
  readOps,
  resolve,
} from './edit';
export type { Op } from './edit';
export * as inspect from './inspect';
export { describe, shape } from './describe';
export { check, formatIssue, issueOf, overflowIssues } from './check';
export type { CheckOptions, Issue } from './check';
export { debugStr } from './rust';
