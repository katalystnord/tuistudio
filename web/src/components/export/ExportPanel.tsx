// Export panel for previewing and exporting TUI designs

import { useState } from 'react';
import { Download, Copy, Eye } from 'lucide-react';
import { useComponentStore, useCanvasStore, useThemeStore } from '../../stores';
import {
  cellsHtml,
  cellsHtmlPage,
  exportCells,
  type CellFormat,
  type CellInput,
} from '../../utils/export/cellExport';
import { saveToDownloadFolder } from '../../utils/downloadManager';
import {
  isDesktop,
  saveTextAs,
  copyText,
  showMessage,
  chooseFolder,
  writeIntoFolder,
} from '../../utils/desktop';
import { TARGETS } from '../../gen';
import {
  GENERATED_FORMATS,
  generatedCode,
  type GeneratedCode,
} from '../../utils/export/generatedCode';

type ExportMode = 'preview' | 'text' | 'code';

/** The design as the canvas renders it: its tree, theme and size. */
function useCellInput(): CellInput {
  const root = useComponentStore((s) => s.root);
  const theme = useThemeStore((s) => s.currentTheme);
  const canvas = useCanvasStore();
  return {
    root,
    theme,
    width: canvas.width,
    height: canvas.height,
    responsive: canvas.sizeMode === 'responsive',
  };
}

export function ExportPanel() {
  const canvasStore = useCanvasStore();
  const input = useCellInput();

  const [mode, setMode] = useState<ExportMode>('preview');
  const [textFormat, setTextFormat] = useState<CellFormat>('ansi');
  const [codeFormat, setCodeFormat] = useState('opentui');
  const [goPackage, setGoPackage] = useState('ui');
  const [copied, setCopied] = useState(false);

  // Every framework comes from the generators (src/gen), which draw exactly
  // what the editor shows (Blessed and notcurses list what they cannot);
  // text, ANSI and HTML are the renderer's cells (utils/export/cellExport).
  const generated =
    mode === 'code' && GENERATED_FORMATS.has(codeFormat)
      ? generatedCode(codeFormat, canvasStore.width, canvasStore.height, goPackage)
      : null;

  const getOutput = () => {
    if (mode === 'code') {
      if (generated) return generated.code;
      return cellsHtmlPage(input);
    }
    return exportCells(input, textFormat);
  };

  const handleCopy = async () => {
    await copyText(getOutput());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = async () => {
    if (generated) {
      await saveGenerated(generated);
      return;
    }
    const output = mode === 'code' ? cellsHtmlPage(input) : exportCells(input, textFormat);

    const extension = mode === 'code' ? '.html' : '.txt';
    const filename = `tui-design${extension}`;
    const mimeType = mode === 'code' ? 'text/html' : 'text/plain';

    // Try saving to the user's selected download folder first
    const savedToFolder = await saveToDownloadFolder(output, filename);
    if (savedToFolder) return;

    // The desktop webview has no download manager, so ask where to save instead
    if (isDesktop()) {
      try {
        await saveTextAs(filename, output, [{ label: extension, pattern: `*${extension}` }]);
      } catch (err) {
        await showMessage(`Failed to save file: ${err}`);
      }
      return;
    }

    // Fall back to browser download link
    const blob = new Blob([output], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="p-4 border-b border-border">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase mb-3">Export</h2>

        {/* Mode Selection */}
        <div className="flex gap-2 mb-4">
          <button
            onClick={() => setMode('preview')}
            className={`flex-1 px-3 py-2 rounded text-sm font-medium transition-colors ${
              mode === 'preview'
                ? 'bg-primary text-primary-foreground'
                : 'bg-secondary hover:bg-secondary/80'
            }`}
          >
            <Eye className="w-4 h-4 inline mr-1" />
            Preview
          </button>
          <button
            onClick={() => setMode('text')}
            className={`flex-1 px-3 py-2 rounded text-sm font-medium transition-colors ${
              mode === 'text'
                ? 'bg-primary text-primary-foreground'
                : 'bg-secondary hover:bg-secondary/80'
            }`}
          >
            Text/ANSI
          </button>
          <button
            onClick={() => setMode('code')}
            className={`flex-1 px-3 py-2 rounded text-sm font-medium transition-colors ${
              mode === 'code'
                ? 'bg-primary text-primary-foreground'
                : 'bg-secondary hover:bg-secondary/80'
            }`}
          >
            Code
          </button>
        </div>

        {/* Format Options */}
        {mode === 'text' && (
          <div>
            <label className="text-sm font-medium mb-2 block">Text Format</label>
            <select
              value={textFormat}
              onChange={(e) => setTextFormat(e.target.value as CellFormat)}
              className="w-full px-3 py-2 bg-secondary border border-border rounded text-sm"
            >
              <option value="text">Plain Text</option>
              <option value="ansi">ANSI 16 Colors</option>
              <option value="ansi256">ANSI 256 Colors</option>
              <option value="trueColor">True Color (24-bit)</option>
            </select>
          </div>
        )}

        {mode === 'code' && (
          <div>
            <label className="text-sm font-medium mb-2 block">Framework</label>
            <select
              value={codeFormat}
              onChange={(e) => setCodeFormat(e.target.value)}
              className="w-full px-3 py-2 bg-secondary border border-border rounded text-sm"
            >
              {TARGETS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} ({t.language})
                </option>
              ))}
              <option value="html">HTML + CSS</option>
            </select>
            {generated && generated.target.language === 'Go' && (
              <div className="mt-3">
                <label className="text-sm font-medium mb-2 block">Go package</label>
                <input
                  value={goPackage}
                  onChange={(e) => setGoPackage(e.target.value)}
                  className="w-full px-3 py-2 bg-secondary border border-border rounded text-sm font-mono"
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Preview/Output */}
      <div className="flex-1 overflow-auto p-4">
        {mode === 'preview' && <AnsiOutput input={input} format="trueColor" />}
        {mode === 'text' && textFormat === 'text' && (
          <pre className="text-xs font-mono bg-secondary p-4 rounded overflow-auto whitespace-pre border border-border">
            {exportCells(input, 'text') || 'No components to export'}
          </pre>
        )}
        {mode === 'text' && textFormat !== 'text' && (
          <AnsiOutput input={input} format={textFormat} />
        )}
        {mode === 'code' && generated && <GeneratedOutput generated={generated} />}
        {mode === 'code' && !generated && (
          <pre className="text-xs font-mono bg-secondary p-4 rounded overflow-auto border border-border">
            {cellsHtmlPage(input)}
          </pre>
        )}
      </div>

      {/* Actions */}
      <div className="p-4 border-t border-border space-y-2">
        <button
          onClick={handleCopy}
          className="w-full px-3 py-2 bg-secondary hover:bg-secondary/80 rounded text-sm font-medium flex items-center justify-center gap-2"
        >
          <Copy className="w-4 h-4" />
          {copied ? 'Copied!' : 'Copy to Clipboard'}
        </button>
        <button
          onClick={handleDownload}
          className="w-full px-3 py-2 bg-primary hover:bg-primary/80 text-primary-foreground rounded text-sm font-medium flex items-center justify-center gap-2"
        >
          <Download className="w-4 h-4" />
          Download File
        </button>
      </div>
    </div>
  );
}

/** ANSI output shown as HTML, on the theme's background. */
function AnsiOutput({ input, format }: { input: CellInput; format: CellFormat }) {
  const { html, background } = cellsHtml(input, format);
  return (
    <div
      className="text-xs font-mono p-4 rounded overflow-auto leading-none border border-border"
      style={{ background, whiteSpace: 'pre' }}
      dangerouslySetInnerHTML={{ __html: input.root ? html : 'No components to preview' }}
    />
  );
}

/**
 * Save the generated file and the files it needs beside it: into the chosen
 * download folder when there is one; on desktop into a folder asked for (a
 * save dialog when there is nothing to put beside it); in the browser as
 * downloads.
 */
async function saveGenerated(g: GeneratedCode): Promise<void> {
  const files: [string, string][] = [[g.fileName, g.code], ...g.support];
  try {
    let inFolder = true;
    for (const [name, text] of files) {
      if (!(await saveToDownloadFolder(text, name))) {
        inFolder = false;
        break;
      }
    }
    if (inFolder) return;
    if (isDesktop()) {
      if (g.support.length === 0) {
        await saveTextAs(g.fileName, g.code, [
          { label: g.target.label, pattern: `*${g.target.extension}` },
        ]);
        return;
      }
      const folder = await chooseFolder(
        `Folder for ${g.fileName} and ${g.support.map(([n]) => n).join(', ')}`
      );
      if (!folder) return;
      for (const [name, text] of files) await writeIntoFolder(folder, name, text);
      return;
    }
    for (const [name, text] of files) download(name, text);
  } catch (err) {
    await showMessage(`Failed to save file: ${err}`);
  }
}

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function GeneratedOutput({ generated: g }: { generated: GeneratedCode }) {
  return (
    <div className="space-y-3">
      <div className="text-xs text-muted-foreground space-y-1">
        <p>
          {g.target.label} ({g.target.language}): <span className="font-mono">{g.fileName}</span>,
          laid out at the canvas size, drawing exactly what the canvas shows.
        </p>
        {g.gaps.length === 0 ? (
          <p>Every component is drawn as in the editor.</p>
        ) : (
          <div>
            <p>Drawn differently from the editor:</p>
            <ul className="list-disc ml-5">
              {g.gaps.map((gap) => (
                <li key={gap.component}>
                  {gap.component}: {gap.lost.join(', ')}
                </li>
              ))}
            </ul>
          </div>
        )}
        {g.support.map(([name, text]) => (
          <p key={name}>
            It draws with <span className="font-mono">{name}</span>, which belongs in the same
            folder (and Go package) as the generated file. Download File saves both;{' '}
            <button className="underline" onClick={() => download(name, text)}>
              download {name}
            </button>{' '}
            on its own.
          </p>
        ))}
      </div>
      <pre className="text-xs font-mono bg-secondary p-4 rounded overflow-auto border border-border">
        {g.code}
      </pre>
    </div>
  );
}
