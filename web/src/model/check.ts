// Everything `tuistudio check` reports: lint, components that overflow at the
// given canvas size, and (found by the caller, which can read files) event
// handlers missing from the program. Ported from the Rust rewrite's
// `lint::check` and `lint::overflow_issues` (tuistudio-rs, crates/core/src/lint.rs).

import type { TuiFile } from './file';
import { formatProblem, lint, type Problem } from './lint';
import { LayoutEngine } from '../utils/layout/engine';
import type { ComponentNode } from '../types';

/** A problem as the Rust `Issue` serialises it (`tuistudio check --format json`). */
export interface Issue {
  severity: 'error' | 'warning';
  id: string;
  name: string;
  type: string;
  field: string;
  message: string;
}

export const issueOf = (p: Problem): Issue => ({
  severity: p.severity,
  id: p.id,
  name: p.name,
  type: p.type,
  field: p.field,
  message: p.message,
});

/** One line, as the Rust `Issue` displays. */
export const formatIssue = (i: Issue): string => formatProblem({ ...i, path: '' });

export interface CheckOptions {
  width: number;
  height: number;
  responsive: boolean;
}

/** Lint and overflow, plus `extra` (the handler check), errors first. */
export function check(file: TuiFile, opts: CheckOptions, extra: readonly Issue[] = []): Issue[] {
  const issues = [...lint(file).map(issueOf), ...overflowIssues(file, opts), ...extra];
  // A stable sort, as Rust's `sort_by_key`.
  return [
    ...issues.filter((i) => i.severity === 'error'),
    ...issues.filter((i) => i.severity === 'warning'),
  ];
}

/** Components that overflow their parent at the given canvas size, as warnings. */
export function overflowIssues(file: TuiFile, opts: CheckOptions): Issue[] {
  const layout = new LayoutEngine();
  layout.calculateLayout(file.tree, opts.width, opts.height, opts.responsive);
  const warnings = new Set(layout.getNodesWithWarnings());
  const out: Issue[] = [];
  const walk = (n: ComponentNode) => {
    if (warnings.has(n.id)) {
      out.push({
        severity: 'warning',
        id: n.id,
        name: typeof n.name === 'string' ? n.name : '',
        type: String(n.type),
        field: '',
        message: 'overflows its parent',
      });
    }
    for (const c of Array.isArray(n.children) ? n.children : []) walk(c);
  };
  walk(file.tree);
  return out;
}
