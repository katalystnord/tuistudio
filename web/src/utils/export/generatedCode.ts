// The export panel's side of the code generators (src/gen): the design as it
// would be saved, generated for a target, with the files it needs beside it
// and what the target cannot draw.

import type { Design } from '../../core';
import { TARGETS, gaps, generate, supportFiles, type Gap, type Target } from '../../gen';
import { buildTuiData } from '../fileOps';

/** The export formats the generators handle: every framework (HTML is the text exporter's). */
export const GENERATED_FORMATS = new Set<string>(TARGETS.map((t) => t.id));

export interface GeneratedCode {
  target: Target;
  /** The generated file's name: the design's file name with the target's extension. */
  fileName: string;
  code: string;
  /** Files the code needs in the same folder, as [name, contents]. */
  support: [string, string][];
  /** What the target draws differently from the editor, by component. */
  gaps: Gap[];
}

/**
 * The open design generated for `targetId` at the canvas size. Its name for
 * generated identifiers comes from its file name (`dashboard.tui` gives
 * `Dashboard`), as with `tuistudio generate`; `pkg` is the Go package.
 */
export function generatedCode(
  targetId: string,
  width: number,
  height: number,
  pkg: string
): GeneratedCode | null {
  const target = TARGETS.find((t) => t.id === targetId);
  const data = buildTuiData();
  if (!target || !data) return null;
  const design = JSON.parse(data.json) as Design;
  const source = data.suggestedName;
  const stem = source.replace(/\.tui$/i, '') || 'design';
  const opts = { width, height, responsive: false };
  const goPackage = pkg.trim() || 'ui';
  return {
    target,
    fileName: `${target.id === 'ratatui' ? stem.toLowerCase().replace(/[^a-z0-9_]/g, '_') : stem}${target.extension}`,
    code: generate(target.id, design, opts, stem, goPackage, source),
    support: supportFiles(target.id, goPackage),
    gaps: gaps(target.id, design, opts),
  };
}
