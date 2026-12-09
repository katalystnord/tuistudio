// The headless core: the cell renderer, the kit and the themes, first ported
// from the Rust rewrite's core (render.rs, kit.rs, theme.rs).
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
  screenSize,
  sameChars,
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
} from './render';
