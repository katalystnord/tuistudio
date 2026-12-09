// Export panel for previewing and exporting TUI designs

import { useState } from 'react';
import { Download, Copy, Eye } from 'lucide-react';
import { useComponentStore, useCanvasStore } from '../../stores';
import { exportToText, exportToCode, exportToHtmlFile, ansiToHtml } from '../../utils/export';
import { saveToDownloadFolder } from '../../utils/downloadManager';
import {
  isDesktop,
  saveTextAs,
  copyText,
  showMessage,
  chooseFolder,
  writeIntoFolder,
} from '../../utils/desktop';
import {
  GENERATED_FORMATS,
  generatedCode,
  type GeneratedCode,
} from '../../utils/export/generatedCode';
// ExportFormat is typed as an interface but used as a string in the codebase
type CodeFormat = any;

type ExportMode = 'preview' | 'text' | 'code';

export function ExportPanel() {
  const componentStore = useComponentStore();
  const canvasStore = useCanvasStore();

  const [mode, setMode] = useState<ExportMode>('preview');
  const [textFormat, setTextFormat] = useState<'text' | 'ansi' | 'ansi256' | 'trueColor'>('ansi');
  const [codeFormat, setCodeFormat] = useState('opentui');
  const [goPackage, setGoPackage] = useState('ui');
  const [copied, setCopied] = useState(false);

  // Ratatui, Bubble Tea and tview come from the generators (src/gen), which
  // draw exactly what the editor shows; the other formats from the old exporter.
  const generated =
    mode === 'code' && GENERATED_FORMATS.has(codeFormat)
      ? generatedCode(codeFormat, canvasStore.width, canvasStore.height, goPackage)
      : null;

  const getOutput = () => {
    if (mode === 'code') {
      if (generated) return generated.code;
      if (codeFormat === 'html') {
        return exportToHtmlFile(componentStore.root, canvasStore.width, canvasStore.height);
      }
      return exportToCode(componentStore.root, codeFormat as CodeFormat);
    }
    return exportToText(componentStore.root, {
      format: textFormat,
      width: canvasStore.width,
      height: canvasStore.height,
    });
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
    const output =
      mode === 'code'
        ? codeFormat === 'html'
          ? exportToHtmlFile(componentStore.root, canvasStore.width, canvasStore.height)
          : exportToCode(componentStore.root, codeFormat as CodeFormat)
        : exportToText(componentStore.root, {
            format: textFormat,
            width: canvasStore.width,
            height: canvasStore.height,
            includeMetadata: true,
          });

    const extension = mode === 'code' ? getCodeExtension(codeFormat) : '.txt';
    const filename = `tui-design${extension}`;
    const mimeType = codeFormat === 'html' && mode === 'code' ? 'text/html' : 'text/plain';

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
              onChange={(e) =>
                setTextFormat(e.target.value as 'text' | 'ansi' | 'ansi256' | 'trueColor')
              }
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
              <option value="opentui">OpenTUI (React)</option>
              <option value="ink">Ink (React)</option>
              <option value="bubbletea">Bubble Tea (Go)</option>
              <option value="blessed">Blessed (Node.js)</option>
              <option value="textual">Textual (Python)</option>
              <option value="html">HTML + CSS</option>
              <option value="ratatui">Ratatui (Rust)</option>
              <option value="tview">tview (Go)</option>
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
        {mode === 'preview' && <PreviewOutput />}
        {mode === 'text' && (
          <TextOutput format={textFormat} width={canvasStore.width} height={canvasStore.height} />
        )}
        {mode === 'code' && generated && <GeneratedOutput generated={generated} />}
        {mode === 'code' && !generated && <CodeOutput format={codeFormat} />}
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

function PreviewOutput() {
  const componentStore = useComponentStore();
  const canvasStore = useCanvasStore();

  const ansiOutput = exportToText(componentStore.root, {
    format: 'ansi',
    width: canvasStore.width,
    height: canvasStore.height,
  });

  const html = ansiToHtml(ansiOutput);

  return (
    <div
      className="text-xs font-mono bg-black text-[#cccccc] p-4 rounded overflow-auto leading-[1.4] border border-border"
      style={{ fontFamily: "'Courier New', Consolas, Monaco, monospace", whiteSpace: 'pre' }}
      dangerouslySetInnerHTML={{ __html: html || 'No components to preview' }}
    />
  );
}

function TextOutput({ format, width, height }: { format: string; width: number; height: number }) {
  const componentStore = useComponentStore();

  if (format === 'text') {
    const output = exportToText(componentStore.root, { format: 'text', width, height });
    return (
      <pre className="text-xs font-mono bg-secondary p-4 rounded overflow-auto whitespace-pre border border-border">
        {output || 'No components to export'}
      </pre>
    );
  }

  // For ANSI formats, show a visual (HTML) representation
  const ansiOutput = exportToText(componentStore.root, {
    format: format as 'ansi' | 'ansi256' | 'trueColor',
    width,
    height,
  });
  const html = ansiToHtml(ansiOutput);

  return (
    <div
      className="text-xs font-mono bg-black text-[#cccccc] p-4 rounded overflow-auto leading-[1.4] border border-border"
      style={{ fontFamily: "'Courier New', Consolas, Monaco, monospace", whiteSpace: 'pre' }}
      dangerouslySetInnerHTML={{ __html: html || 'No components to export' }}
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

function CodeOutput({ format }: { format: string }) {
  const componentStore = useComponentStore();
  const canvasStore = useCanvasStore();

  const output =
    format === 'html'
      ? exportToHtmlFile(componentStore.root, canvasStore.width, canvasStore.height)
      : exportToCode(componentStore.root, format as CodeFormat);

  return (
    <pre className="text-xs font-mono bg-secondary p-4 rounded overflow-auto border border-border">
      {output}
    </pre>
  );
}

function getCodeExtension(format: string): string {
  switch (format) {
    case 'opentui':
    case 'ink':
      return '.tsx';
    case 'bubbletea':
    case 'tview':
      return '.go';
    case 'blessed':
      return '.js';
    case 'textual':
      return '.py';
    case 'html':
      return '.html';
    case 'ratatui':
      return '.rs';
    default:
      return '.txt';
  }
}
