// The headless core: the cell renderer, the kit and the themes, ported from
// the Rust core (tuistudio-rs/crates/core/src/render.rs, kit.rs, theme.rs).
// No React, no DOM, no stores.

export * from './cells';
export * as kit from './kit';
export * from './theme';
export {
  Exec,
  Gradient,
  borderChars,
  dataLines,
  defaultRenderOptions,
  drawList,
  isPlain,
  legend,
  lineWidth,
  offset,
  render,
  themeName,
  toAnsi,
  toAnsiWith,
  toText,
} from './render';
export type {
  Align,
  AnsiColorMode,
  Area,
  Border,
  BorderChars,
  Content,
  Data,
  Design,
  Drawn,
  Line,
  Op,
  Region,
  RenderOptions,
  Rendered,
  Seg,
} from './render';
