// The MCP tools' names, descriptions and argument schemas, as the Rust
// rewrite's tuistudio-mcp lists them (rmcp and schemars wrote those), so an
// agent sees the same tools from either server. One difference, on purpose:
// the layout argument takes "fixed" only (this build has no "web" layout).

export const TOOLS = [
  {
    name: 'check',
    description:
      'Problems in the design (errors and warnings, named by component and\nfield), and with code_dir, event handlers missing from the code.',
    inputSchema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $defs: {
        Mode: {
          description: 'Which layout rules to use.',
          oneOf: [
            {
              description: 'The corrected engine (the default, and the only one in this build).',
              type: 'string',
              const: 'fixed',
            },
          ],
        },
      },
      type: 'object',
      properties: {
        file: {
          description: 'The .tui file, relative to the project folder.',
          type: 'string',
        },
        width: {
          description: 'Canvas width used to find overflowing components (default 80).',
          type: ['integer', 'null'],
          format: 'uint16',
          minimum: 0,
          maximum: 65535,
        },
        height: {
          description: 'Canvas height (default 25).',
          type: ['integer', 'null'],
          format: 'uint16',
          minimum: 0,
          maximum: 65535,
        },
        responsive: {
          description: 'The root fills the canvas (default false).',
          type: ['boolean', 'null'],
        },
        layout: {
          description: '"fixed" (default, the corrected layout; the only one in this build).',
          anyOf: [
            {
              $ref: '#/$defs/Mode',
            },
            {
              type: 'null',
            },
          ],
        },
        code_dir: {
          description:
            "Folder with the program's source code; every event handler the design\nnames must appear there as an identifier.",
          type: ['string', 'null'],
        },
      },
      required: ['file'],
    },
    annotations: {
      readOnlyHint: true,
    },
  },
  {
    name: 'components',
    description:
      'The component types (one line each), or one type in full: its props,\ntheir value shapes and its defaults.',
    inputSchema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      properties: {
        type: {
          description: 'One component type to describe in full, e.g. "Table"; omit for all types.',
          type: ['string', 'null'],
        },
      },
      type: 'object',
    },
    annotations: {
      readOnlyHint: true,
    },
  },
  {
    name: 'edit',
    description:
      'Change a design with structured operations and save it. All or nothing:\nif an operation fails or the result would have a new error, the file is\nnot touched and the reason is returned.',
    inputSchema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $defs: {
        Op: {
          description: 'One edit. In JSON: `{"op": "add", ...}` and so on.',
          oneOf: [
            {
              description: "Add a new component under `parent`, starting from its type's defaults.",
              type: 'object',
              properties: {
                op: {
                  type: 'string',
                  const: 'add',
                },
                parent: {
                  description: 'Id or unique name of the container to add it to.',
                  type: 'string',
                },
                type: {
                  description: 'Component type, e.g. "Button".',
                  type: 'string',
                },
                name: {
                  description: 'Name code will refer to it by; unique in the design.',
                  type: 'string',
                },
                index: {
                  description: "Position among the parent's children (0 = first); default last.",
                  type: ['integer', 'null'],
                  format: 'uint',
                  minimum: 0,
                  default: null,
                },
                props: {
                  description: 'Props to set over the defaults (null removes one).',
                  type: 'object',
                  additionalProperties: true,
                  default: {},
                },
                layout: {
                  description: 'Layout fields to set over the defaults.',
                  type: 'object',
                  additionalProperties: true,
                  default: {},
                },
                style: {
                  description: 'Style fields to set over the defaults.',
                  type: 'object',
                  additionalProperties: true,
                  default: {},
                },
                events: {
                  description: 'Event name to handler function name, over the defaults.',
                  type: 'object',
                  additionalProperties: true,
                  default: {},
                },
              },
              additionalProperties: false,
              required: ['op', 'parent', 'type', 'name'],
            },
            {
              description: 'Change an existing component. Only the given fields change.',
              type: 'object',
              properties: {
                op: {
                  type: 'string',
                  const: 'set',
                },
                target: {
                  description: 'Id or unique name of the component.',
                  type: 'string',
                },
                name: {
                  description: 'A new name.',
                  type: ['string', 'null'],
                  default: null,
                },
                props: {
                  type: 'object',
                  additionalProperties: true,
                  default: {},
                },
                layout: {
                  type: 'object',
                  additionalProperties: true,
                  default: {},
                },
                style: {
                  type: 'object',
                  additionalProperties: true,
                  default: {},
                },
                events: {
                  type: 'object',
                  additionalProperties: true,
                  default: {},
                },
                hidden: {
                  type: ['boolean', 'null'],
                  default: null,
                },
                locked: {
                  type: ['boolean', 'null'],
                  default: null,
                },
              },
              additionalProperties: false,
              required: ['op', 'target'],
            },
            {
              description: 'Move a component (with its children) under another container.',
              type: 'object',
              properties: {
                op: {
                  type: 'string',
                  const: 'move',
                },
                target: {
                  type: 'string',
                },
                parent: {
                  type: 'string',
                },
                index: {
                  type: ['integer', 'null'],
                  format: 'uint',
                  minimum: 0,
                  default: null,
                },
              },
              additionalProperties: false,
              required: ['op', 'target', 'parent'],
            },
            {
              description: 'Remove a component and its children.',
              type: 'object',
              properties: {
                op: {
                  type: 'string',
                  const: 'remove',
                },
                target: {
                  type: 'string',
                },
              },
              additionalProperties: false,
              required: ['op', 'target'],
            },
            {
              description: "Change the design's own name or theme.",
              type: 'object',
              properties: {
                op: {
                  type: 'string',
                  const: 'set_meta',
                },
                name: {
                  type: ['string', 'null'],
                  default: null,
                },
                theme: {
                  type: ['string', 'null'],
                  default: null,
                },
              },
              additionalProperties: false,
              required: ['op'],
            },
          ],
        },
      },
      type: 'object',
      properties: {
        file: {
          description: 'The .tui file, relative to the project folder.',
          type: 'string',
        },
        ops: {
          description:
            'Operations, applied in order, all or nothing. Components are named by id\nor unique name; in props/layout/style/events, null removes a key.\nExamples: {"op":"add","parent":"sidebar","type":"Button","name":"save",\n"props":{"label":"Save"},"events":{"onClick":"saveFile"}};\n{"op":"set","target":"title","props":{"content":"Deploys"}};\n{"op":"move","target":"save","parent":"footer","index":0};\n{"op":"remove","target":"old_panel"}; {"op":"set_meta","theme":"nord"}.',
          type: 'array',
          items: {
            $ref: '#/$defs/Op',
          },
        },
      },
      required: ['file', 'ops'],
    },
  },
  {
    name: 'generate',
    description:
      'The design as source code for a framework, drawing exactly what render\nshows. Returns the code, or writes it to `output`.',
    inputSchema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $defs: {
        Mode: {
          description: 'Which layout rules to use.',
          oneOf: [
            {
              description: 'The corrected engine (the default, and the only one in this build).',
              type: 'string',
              const: 'fixed',
            },
          ],
        },
      },
      type: 'object',
      properties: {
        file: {
          description: 'The .tui file, relative to the project folder.',
          type: 'string',
        },
        target: {
          description:
            'The framework: "ratatui" (Rust), "bubbletea" (Go, with Lip Gloss),\n"textual" (Python), "ink" (TypeScript, React), "opentui"\n(TypeScript, Bun), "blessed" (JavaScript, 256 colours), "tview"\n(Go, on tcell) or "notcurses" (C).',
          type: 'string',
        },
        package: {
          description: 'For bubbletea: the Go package (default "ui").',
          type: ['string', 'null'],
        },
        width: {
          description: 'Canvas width the design is laid out at (default 80).',
          type: ['integer', 'null'],
          format: 'uint16',
          minimum: 0,
          maximum: 65535,
        },
        height: {
          description: 'Canvas height (default 25).',
          type: ['integer', 'null'],
          format: 'uint16',
          minimum: 0,
          maximum: 65535,
        },
        responsive: {
          description: 'The root fills the canvas (default false).',
          type: ['boolean', 'null'],
        },
        layout: {
          description: '"fixed" (default, the corrected layout; the only one in this build).',
          anyOf: [
            {
              $ref: '#/$defs/Mode',
            },
            {
              type: 'null',
            },
          ],
        },
        output: {
          description:
            'Write the code to this file, relative to the project folder, instead of\nreturning it.',
          type: ['string', 'null'],
        },
      },
      required: ['file', 'target'],
    },
  },
  {
    name: 'inspect',
    description:
      "The component tree: names, types, ids, events, and the props, layout and\nstyle that differ from each type's defaults.",
    inputSchema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      required: ['file'],
      type: 'object',
      properties: {
        file: {
          description: 'The .tui file, relative to the project folder.',
          type: 'string',
        },
      },
    },
    annotations: {
      readOnlyHint: true,
    },
  },
  {
    name: 'new_design',
    description: 'Create a new, empty design: a Screen of the given size.',
    inputSchema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      required: ['file', 'name'],
      type: 'object',
      properties: {
        file: {
          description:
            'Where to create it, relative to the project folder; must end in .tui and not exist yet.',
          type: 'string',
        },
        name: {
          description: "The design's name, also the root Screen's name.",
          type: 'string',
        },
        width: {
          description: 'Width in cells (default 80).',
          type: ['integer', 'null'],
          format: 'uint16',
          minimum: 0,
          maximum: 65535,
        },
        height: {
          description: 'Height in cells (default 24).',
          type: ['integer', 'null'],
          format: 'uint16',
          minimum: 0,
          maximum: 65535,
        },
        theme: {
          description: 'Colour theme (default dracula).',
          type: ['string', 'null'],
        },
      },
    },
  },
  {
    name: 'render',
    description: 'The design as terminal cells, followed by a legend of its components.',
    inputSchema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $defs: {
        Mode: {
          description: 'Which layout rules to use.',
          oneOf: [
            {
              description: 'The corrected engine (the default, and the only one in this build).',
              type: 'string',
              const: 'fixed',
            },
          ],
        },
      },
      type: 'object',
      properties: {
        file: {
          description: 'The .tui file, relative to the project folder.',
          type: 'string',
        },
        width: {
          description: 'Canvas width in cells (default 80).',
          type: ['integer', 'null'],
          format: 'uint16',
          minimum: 0,
          maximum: 65535,
        },
        height: {
          description: 'Canvas height in cells (default 25).',
          type: ['integer', 'null'],
          format: 'uint16',
          minimum: 0,
          maximum: 65535,
        },
        responsive: {
          description: 'The root fills the canvas, ignoring its own size (default false).',
          type: ['boolean', 'null'],
        },
        legend: {
          description: 'Add the legend of components and their cells (default true).',
          type: ['boolean', 'null'],
        },
        layout: {
          description: '"fixed" (default, the corrected layout; the only one in this build).',
          anyOf: [
            {
              $ref: '#/$defs/Mode',
            },
            {
              type: 'null',
            },
          ],
        },
      },
      required: ['file'],
    },
    annotations: {
      readOnlyHint: true,
    },
  },
];
