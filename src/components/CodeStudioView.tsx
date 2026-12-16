import React, { useEffect, useRef, useState } from 'react';
import {
  Code2,
  Cpu,
  Download,
  FileText,
  Play,
  Plus,
  Save,
  Terminal,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { isEditableTextFile } from '../utils/fileHelpers';
import type { WorkspaceFile } from '../types/workspace';

interface CodeStudioViewProps {
  files: WorkspaceFile[];
  activeFileId: number | null;
  editorText: string;
  runOutput: string;
  onSelectFile: (id: number) => void;
  onChangeText: (text: string) => void;
  onCreateFile: () => void;
  onSaveEditor: () => void;
  onOpenSaveOptions: () => void;
  onRunCode: (options?: { stdin?: string }) => Promise<{
    output: string;
    compilerOutput?: string;
  } | void>;
  onDownloadFile: (id: number) => void;
  onToast: (msg: string) => void;
}

export function CodeStudioView({
  files,
  activeFileId,
  editorText,
  runOutput,
  onSelectFile,
  onChangeText,
  onCreateFile,
  onSaveEditor,
  onOpenSaveOptions,
  onRunCode,
  onDownloadFile,
  onToast,
}: CodeStudioViewProps) {
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const [stdinText, setStdinText] = useState('');
  const [showStdin, setShowStdin] = useState(false);
  const [outputTab, setOutputTab] = useState<'output' | 'markdown'>('output');
  const [isRunning, setIsRunning] = useState(false);
  const [fontScaleIdx, setFontScaleIdx] = useState(1);
  const fontScaleClasses = [
    { size: '12px', editor: 'text-xs leading-6', gutter: 'text-[11px] leading-6' },
    { size: '13px', editor: 'text-[13px] leading-6', gutter: 'text-xs leading-6' },
    { size: '15px', editor: 'text-[15px] leading-7', gutter: 'text-xs leading-7' },
    { size: '17px', editor: 'text-[17px] leading-7', gutter: 'text-sm leading-7' },
  ];
  const fontScale = fontScaleClasses[fontScaleIdx] || fontScaleClasses[1];

  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [fileOpenTime, setFileOpenTime] = useState<string>('');
  const [serverCapabilities, setServerCapabilities] = useState<{
    gcc: boolean;
    gpp: boolean;
    python3: boolean;
    bash?: boolean;
    sql?: boolean;
    typescript?: boolean;
  } | null>(null);

  useEffect(() => {
    const onUp = () => setIsOnline(true);
    const onDown = () => setIsOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);

    fetch('/api/capabilities')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setServerCapabilities(data);
      })
      .catch(() => undefined);

    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, []);

  const codeFiles = files.filter((f) => isEditableTextFile(f));
  const activeFile = codeFiles.find((x) => x.id === activeFileId) || codeFiles[0] || null;
  const code = activeFile ? editorText : '// Start with an idea\n';
  const lines = code.split('\n');
  const isWeb = activeFile?.file_type === 'web' || activeFile?.language === 'html';
  const isMarkdown = activeFile?.language === 'markdown';
  const currentLang = activeFile?.language || 'c';

  useEffect(() => {
    if (activeFile && activeFile.id !== activeFileId) {
      onSelectFile(activeFile.id);
    }
    setFileOpenTime(
      new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    );
  }, [activeFile, activeFileId, onSelectFile]);

  useEffect(() => {
    if (isMarkdown && outputTab === 'output') {
      setOutputTab('markdown');
    } else if (!isMarkdown && outputTab === 'markdown') {
      setOutputTab('output');
    }
  }, [isMarkdown, outputTab]);

  const handleEditorScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    if (gutterRef.current) {
      gutterRef.current.scrollTop = e.currentTarget.scrollTop;
    }
  };

  const triggerRun = async () => {
    if (!isOnline) {
      onToast('Internet connection required to run and compile code.');
      return;
    }
    setIsRunning(true);
    setOutputTab('output');
    try {
      await onRunCode({ stdin: stdinText });
    } finally {
      setIsRunning(false);
    }
  };

  const runtimeLabel = isWeb
    ? 'HTML preview'
    : isMarkdown
    ? 'Markdown reader'
    : currentLang === 'c' || currentLang === 'cpp'
    ? 'GCC Compiler'
    : currentLang === 'python'
    ? 'Python 3 runtime'
    : currentLang === 'sql'
    ? 'SQLite 3 SQL'
    : currentLang === 'shell'
    ? 'Bash shell runtime'
    : currentLang === 'typescript'
    ? 'TypeScript + Node'
    : 'JavaScript runtime';

  return (
    <div className="space-y-6">
      <div className="ios-line flex flex-wrap items-end justify-between gap-4 border-b pb-4">
        <div>
          <div className="font-mono text-xs font-medium text-[#8f5b06] dark:text-[#eab347]">
            Write, save &amp; execute
          </div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#181715] dark:text-[#f0ece2]">
            Code Studio
          </h1>
          <p className="mt-1.5 text-sm text-[#575147] dark:text-[#a39d91]">
            Clean editor for C, C++, Python, TypeScript, SQL, Bash, and HTML. Compiling requires internet.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-2 py-1 font-mono text-xs font-medium text-[#575147] dark:text-[#a39d91]">
            {isOnline ? (
              <Wifi className="h-3.5 w-3.5 text-[#236b5e] dark:text-[#6fd1be]" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
            )}
            <span className={isOnline ? 'text-[#181715] dark:text-[#f0ece2]' : ''}>
              {isOnline ? 'Online · Ready' : 'Offline'}
            </span>
          </div>

          <button
            type="button"
            onClick={onCreateFile}
            className="retro-btn-secondary px-3.5 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New code</span>
          </button>
          <button
            type="button"
            onClick={onOpenSaveOptions}
            className="retro-btn-secondary px-3.5 py-2 text-xs"
          >
            <span>Save to…</span>
          </button>
          <button
            type="button"
            onClick={onSaveEditor}
            className="retro-btn-amber px-4 py-2 text-xs"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save</span>
          </button>
          <button
            type="button"
            disabled={isRunning || !isOnline}
            onClick={() => void triggerRun()}
            className="retro-btn-primary px-4 py-2 text-xs disabled:opacity-50"
            title={isOnline ? 'Compile and Run' : 'Internet connection required to run code'}
          >
            <Play className="h-3.5 w-3.5" />
            <span>{isRunning ? 'Running…' : 'Compile & Run'}</span>
          </button>
        </div>
      </div>

      {!isOnline && (
        <div className="rounded-lg border-[1.5px] border-[#8f5b06] bg-[#f4e8ca] px-4 py-3 text-xs font-medium text-[#3b2500] shadow-[2px_2px_0_rgba(143,91,6,0.2)] dark:border-[#eab347]/50 dark:bg-[#272011] dark:text-[#f4d48c]">
          Offline Mode: You can view and edit your code, but compiling and running requires an active internet connection.
        </div>
      )}

      {/* Code Editor Panel */}
      <section className="ios-card overflow-hidden">
        <div className="retro-chrome-bar">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="retro-pip-accent" />
            <span className="retro-pip" />
            <span className="retro-pip" />
          </div>
          <span className="truncate font-mono text-[11px] font-medium text-[#454038] dark:text-[#b5afa2]">
            {activeFile ? activeFile.file_name : 'No file selected'} · Editor
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 border-b border-[#23201b]/25 bg-[#f2ede0] px-4 py-2.5 dark:border-[#2c3038] dark:bg-[#17191e]">
          {codeFiles.length > 0 ? (
            <select
              aria-label="Select code file"
              value={activeFile?.id ?? ''}
              onChange={(e) => onSelectFile(Number(e.target.value))}
              className="retro-input max-w-xs px-3 py-1.5 font-mono text-xs font-medium"
            >
              {codeFiles.map((file) => (
                <option key={file.id} value={file.id}>
                  {file.file_name}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-[#575147] dark:text-[#a39d91]">
              No code file selected
            </span>
          )}

          <button
            type="button"
            onClick={() => setShowStdin((v) => !v)}
            className="retro-btn-secondary px-3 py-1.5 text-xs"
          >
            {showStdin ? 'Hide stdin' : 'Program input (stdin)'}
          </button>

          <div className="flex items-center gap-1 rounded-md border-[1.5px] border-[#2b2721]/50 bg-[#fbf8f2] px-2 py-1 text-xs dark:border-[#353943] dark:bg-[#111317]">
            <button
              type="button"
              onClick={() => setFontScaleIdx((i) => Math.max(0, i - 1))}
              className="px-1.5 font-mono font-semibold text-[#2d2923] hover:text-[#8f5b06] dark:text-[#d7d2c7] dark:hover:text-[#eab347]"
              aria-label="Decrease editor font size"
            >
              A-
            </button>
            <span className="font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">{fontScale.size}</span>
            <button
              type="button"
              onClick={() => setFontScaleIdx((i) => Math.min(fontScaleClasses.length - 1, i + 1))}
              className="px-1.5 font-mono font-semibold text-[#2d2923] hover:text-[#8f5b06] dark:text-[#d7d2c7] dark:hover:text-[#eab347]"
              aria-label="Increase editor font size"
            >
              A+
            </button>
          </div>

          <span className="ml-auto flex items-center gap-2 font-mono text-xs text-[#575147] dark:text-[#a39d91]">
            <Cpu className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
            <span>
              {activeFile?.language?.toUpperCase() || 'TEXT'}
              {serverCapabilities && (currentLang === 'c' || currentLang === 'cpp')
                ? serverCapabilities.gcc
                  ? ' · GCC ready'
                  : ''
                : currentLang === 'sql'
                ? ' · SQLite ready'
                : currentLang === 'shell'
                ? ' · Bash ready'
                : currentLang === 'typescript'
                ? ' · TS runtime'
                : ''}
            </span>
          </span>

          {activeFile && (
            <button
              type="button"
              onClick={() => onDownloadFile(activeFile.id)}
              className="rounded-md p-1.5 text-[#575147] transition hover:bg-[#e2dac9] hover:text-[#181715] dark:text-[#a39d91] dark:hover:bg-[#252931] dark:hover:text-[#f0ece2]"
              title="Download file"
              aria-label="Download file"
            >
              <Download className="h-4 w-4" />
            </button>
          )}
        </div>

        {showStdin && (
          <div className="border-b border-[#23201b]/25 bg-[#ebe4d4] px-4 py-3 dark:border-[#2c3038] dark:bg-[#131519]">
            <label className="block font-mono text-xs font-medium text-[#454038] dark:text-[#c7c1b6]">
              Standard input (passed to scanf / cin / input)
              <textarea
                rows={2}
                value={stdinText}
                onChange={(e) => setStdinText(e.target.value)}
                placeholder="Enter input lines here..."
                className="retro-input font-mono mt-1.5 w-full px-3 py-2 text-xs"
              />
            </label>
          </div>
        )}

        {activeFile ? (
          <>
            <div className="retro-screen grid h-[420px] grid-cols-[54px_1fr]">
              <div
                ref={gutterRef}
                className={`font-mono overflow-hidden border-r border-[#262a33] bg-[#13161b]/95 py-4 pr-3 text-right text-[#7a756b] select-none ${fontScale.gutter}`}
              >
                {lines.map((_, idx) => (
                  <div key={idx + 1}>{idx + 1}</div>
                ))}
              </div>
              <textarea
                id="code-editor"
                spellCheck={false}
                value={code}
                onScroll={handleEditorScroll}
                onChange={(e) => onChangeText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                    e.preventDefault();
                    onSaveEditor();
                  } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    if (isOnline) void triggerRun();
                    else onToast('Internet connection required to run and compile code.');
                  }
                }}
                className={`font-mono h-full w-full resize-none bg-transparent p-4 text-[#f0eadc] caret-[#eab347] outline-none ${fontScale.editor}`}
                aria-label="Code editor"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#23201b]/25 bg-[#efe9db] px-4 py-2 font-mono text-[11px] text-[#575147] dark:border-[#2c3038] dark:bg-[#14161a] dark:text-[#a39d91]">
              <span>
                Opened at {fileOpenTime} · {lines.length} {lines.length === 1 ? 'line' : 'lines'}
              </span>
              <span>Ctrl+S to save · Ctrl+Enter to run</span>
            </div>
          </>
        ) : (
          <div className="p-12 text-center">
            <Code2 className="mx-auto h-8 w-8 text-[#575147] dark:text-[#a39d91]" />
            <div className="mt-3 font-display font-bold text-[#181715] dark:text-[#f0ece2]">
              Start with a new code file
            </div>
            <p className="mt-1 text-sm text-[#575147] dark:text-[#a39d91]">
              Create or select a code file to begin editing and running.
            </p>
            <button
              type="button"
              onClick={onCreateFile}
              className="retro-btn-amber mt-4 px-4 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create code file</span>
            </button>
          </div>
        )}
      </section>

      {/* Program Output Console */}
      <section className="ios-card overflow-hidden">
        <div className="retro-chrome-bar">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="retro-pip-accent" />
            <span className="retro-pip" />
            <span className="retro-pip" />
          </div>
          <span className="truncate font-mono text-[11px] font-medium text-[#454038] dark:text-[#b5afa2]">
            Console · {runtimeLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-[#23201b]/25 bg-[#f2ede0] px-4 py-2.5 dark:border-[#2c3038] dark:bg-[#17191e]">
          <button
            type="button"
            onClick={() => setOutputTab('output')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              outputTab === 'output'
                ? 'border-[1.5px] border-[#181715] bg-[#181715] text-[#f4c96b] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311]'
                : 'border border-transparent text-[#454038] hover:bg-[#e2dac9] dark:text-[#b5afa2] dark:hover:bg-[#23272f]'
            }`}
          >
            <Terminal className="h-3.5 w-3.5" />
            <span>Program Output</span>
          </button>
          {isMarkdown && (
            <button
              type="button"
              onClick={() => setOutputTab('markdown')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                outputTab === 'markdown'
                  ? 'border-[1.5px] border-[#181715] bg-[#181715] text-[#f4c96b] dark:border-[#eab347] dark:bg-[#eab347] dark:text-[#141311]'
                  : 'border border-transparent text-[#454038] hover:bg-[#e2dac9] dark:text-[#b5afa2] dark:hover:bg-[#23272f]'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Markdown Preview</span>
            </button>
          )}
        </div>

        {outputTab === 'markdown' ? (
          <div className="max-h-80 space-y-2 overflow-auto bg-[#fbf8f2] p-6 text-sm leading-6 text-[#181715] dark:bg-[#111317] dark:text-[#f0ece2]">
            {lines.map((line, i) => {
              const trimmed = line.trim();
              if (trimmed.startsWith('### ')) {
                return (
                  <h3 key={i} className="pt-2 font-display text-base font-semibold">
                    {trimmed.slice(4)}
                  </h3>
                );
              }
              if (trimmed.startsWith('## ')) {
                return (
                  <h2 key={i} className="pt-3 font-display text-lg font-bold">
                    {trimmed.slice(3)}
                  </h2>
                );
              }
              if (trimmed.startsWith('# ')) {
                return (
                  <h1 key={i} className="pt-2 font-display text-2xl font-bold">
                    {trimmed.slice(2)}
                  </h1>
                );
              }
              if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
                return (
                  <div key={i} className="pl-4">
                    • {trimmed.slice(2)}
                  </div>
                );
              }
              if (!trimmed) return <div key={i} className="h-2" />;
              return <p key={i}>{line}</p>;
            })}
          </div>
        ) : isWeb && runOutput === 'HTML preview updated' ? (
          <iframe
            title="Code output"
            sandbox="allow-scripts"
            className="h-[320px] w-full bg-white"
            srcDoc={code}
          />
        ) : (
          <pre
            id="run-output"
            className="retro-screen font-mono min-h-32 max-h-72 overflow-auto whitespace-pre-wrap break-words p-4 text-xs leading-5 text-[#f0eadc]"
          >
            {runOutput ||
              'Click Compile & Run to execute C, C++, Python, TypeScript, JavaScript, SQL, Bash, or HTML.'}
          </pre>
        )}
      </section>
    </div>
  );
}
