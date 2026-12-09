// Laying out generated code. The Rust generators pipe Ratatui modules
// through rustfmt and Bubble Tea files through gofmt when those are
// installed. In the browser neither can run, so the code comes out as
// written (it compiles and draws the same); in Node (tests, scripts) pass
// `nodeFormatter` from tests/gen/format.ts, which runs the real tools.

/** Lays out `code` in `language`; returns it unchanged when it cannot. */
export type Formatter = (language: 'rust' | 'go', code: string) => string;
