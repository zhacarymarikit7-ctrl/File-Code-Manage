import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Code2,
  Cpu,
  Download,
  FileCode2,
  FileText,
  Lock,
  Play,
  Plus,
  Save,
  Terminal,
  Upload,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  analyzeTextAsCode,
  getLanguageSpec,
  isHtmlPreviewFile,
  isServerRunnableLanguage,
  isTextFileCandidate,
} from '../utils/codeAnalyzer';
import { isCodeStudioFile, sortWorkspaceFiles } from '../utils/fileHelpers';
import { detectDeviceEnvironment } from '../utils/platformCompat';
import { resolveApiUrl } from '../utils/workspaceRecovery';
import type { WorkspaceFile } from '../types/workspace';

interface CodeStudioViewProps {
  files: WorkspaceFile[];
  activeFileId: number | null;
  editorText: string;
  runOutput: string;
  stdinOverride?: { fileId: number; stdin: string; seq: number } | null;
  onSelectFile: (id: number) => void;
  onChangeText: (text: string) => void;
  onCreateFile: () => void;
  onSaveEditor: () => void;
  onOpenSaveOptions: () => void;
  onRunCode: (options?: {
    stdin?: string;
    languageOverride?: string;
    codeOverride?: string;
    fileIdOverride?: number;
    fileOverride?: WorkspaceFile;
  }) => Promise<{
    output: string;
    compilerOutput?: string;
  } | void>;
  onDownloadFile: (id: number) => void;
  onConvertTextFile?: (id: number) => void;
  onImportTxtAndConvert?: (file: File) => void;
  onToast: (msg: string) => void;
}

export function CodeStudioView({
  files,
  activeFileId,
  editorText,
  runOutput,
  stdinOverride,
  onSelectFile,
  onChangeText,
  onCreateFile,
  onSaveEditor,
  onOpenSaveOptions,
  onRunCode,
  onDownloadFile,
  onConvertTextFile,
  onImportTxtAndConvert,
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
  const shortcutPrefix = useMemo(() => detectDeviceEnvironment().shortcutPrefix, []);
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

    let cancelled = false;
    const unavailable = {
      gcc: false,
      gpp: false,
      python3: false,
      bash: false,
      sql: false,
      typescript: false,
    };

    fetch(resolveApiUrl('api/capabilities'))
      .then((r) => {
        const ct = (r.headers.get('content-type') || '').toLowerCase();
        return r.ok && ct.includes('application/json') ? r.json() : null;
      })
      .then((data) => {
        if (cancelled) return;
        setServerCapabilities(data || unavailable);
      })
      .catch(() => {
        if (!cancelled) setServerCapabilities(unavailable);
      });

    return () => {
      cancelled = true;
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, []);

  const codeFiles = useMemo(
    () =>
      sortWorkspaceFiles(
        files.filter((f) => isCodeStudioFile(f)),
        'locked-asc'
      ),
    [files]
  );
  const activeFile = codeFiles.find((x) => x.id === activeFileId) || codeFiles[0] || null;
  const isReadOnly = Boolean(activeFile?.isReadOnly);
  const code = activeFile ? (isReadOnly ? activeFile.content || '' : editorText) : '// Start with an idea\n';
  const lines = code.split('\n');

  const analysis = useMemo(
    () => (activeFile ? analyzeTextAsCode(code, activeFile.file_name) : null),
    [activeFile?.id, activeFile?.file_name, code]
  );
  const isTxtFile = isTextFileCandidate(activeFile);
  const currentLang = activeFile?.language || 'c';
  const detectedFromTxt =
    isTxtFile && currentLang === 'plaintext' && analysis && analysis.language !== 'plaintext'
      ? analysis
      : null;
  const effectiveLang = detectedFromTxt ? detectedFromTxt.language : currentLang;
  const isHtml =
    (activeFile ? isHtmlPreviewFile(activeFile) : false) || effectiveLang === 'html';
  const isMarkdown = effectiveLang === 'markdown';
  const isJson = effectiveLang === 'json';
  const requiresInternet = isServerRunnableLanguage(effectiveLang);
  const canRunNow = !requiresInternet || isOnline;

  const activeId = activeFile?.id ?? null;

  useEffect(() => {
    if (activeId !== null && activeId !== activeFileId) {
      onSelectFile(activeId);
    }
  }, [activeId, activeFileId, onSelectFile]);

  useEffect(() => {
    setFileOpenTime(
      new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    );
  }, [activeId]);
  useEffect(() => {
    if (activeId === null) {
      setShowStdin(false);
      setStdinText('');
      return;
    }
    const target = codeFiles.find((x) => x.id === activeId);
    const info = target ? analyzeTextAsCode(target.content || '', target.file_name) : null;
    if (stdinOverride && stdinOverride.fileId === activeId) {
      setStdinText(stdinOverride.stdin);
      setShowStdin(Boolean(stdinOverride.stdin || info?.needsInput));
    } else {
      setStdinText('');
      setShowStdin(Boolean(info?.needsInput));
    }
    // Reset input panel only when switching files or receiving a Convert & Run stdin handoff.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, stdinOverride?.seq]);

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

  const triggerRun = async (languageOverride?: string) => {
    const targetLang = languageOverride || effectiveLang;
    if (isServerRunnableLanguage(targetLang) && !isOnline) {
      onToast('Internet connection required to compile and run this language.');
      return;
    }
    setIsRunning(true);
    setOutputTab(targetLang === 'markdown' ? 'markdown' : 'output');
    try {
      await onRunCode({
        stdin: stdinText,
        ...(languageOverride ? { languageOverride } : {}),
      });
    } finally {
      setIsRunning(false);
    }
  };

  const runtimeLabel = isHtml
    ? 'HTML preview'
    : isMarkdown
    ? 'Markdown reader'
    : isJson
    ? 'JSON validator'
    : effectiveLang === 'c'
    ? 'GCC Compiler'
    : effectiveLang === 'cpp'
    ? 'G++ Compiler'
    : effectiveLang === 'python'
    ? 'Python 3 runtime'
    : effectiveLang === 'sql'
    ? 'SQLite 3 SQL'
    : effectiveLang === 'shell'
    ? 'Bash shell runtime'
    : effectiveLang === 'typescript'
    ? 'TypeScript + Node'
    : effectiveLang === 'javascript'
    ? 'JavaScript runtime'
    : getLanguageSpec(effectiveLang).runtimeLabel;

  return (
    <div className="space-y-6">
      <div className="ios-line flex flex-wrap items-end justify-between gap-4 border-b pb-4">
        <div>
          <div className="font-mono text-xs font-medium text-[#8f5b06] dark:text-[#eab347]">
            Write, save &amp; execute
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#181715] dark:text-[#f0ece2] sm:text-3xl">
            Code Studio
          </h1>
          <p className="mt-1.5 text-sm text-[#575147] dark:text-[#a39d91]">
            Editor for C, C++, Python, TypeScript, JavaScript, SQL, Bash, and HTML — plus automatic .txt language detection and conversion.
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

          {onImportTxtAndConvert && (
            <label
              className="retro-btn-secondary cursor-pointer px-3 py-2 text-xs sm:px-3.5"
              title="Pick a .txt file to detect its language, convert to code, and run"
            >
              <Upload className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
              <span>Import .txt</span>
              <input
                type="file"
                accept=".txt,.text,.log,text/plain"
                className="sr-only"
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  e.target.value = '';
                  if (picked) onImportTxtAndConvert(picked);
                }}
              />
            </label>
          )}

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
            <span>{isReadOnly ? 'Save copy…' : 'Save to…'}</span>
          </button>
          <button
            type="button"
            disabled={isReadOnly}
            onClick={onSaveEditor}
            title={
              isReadOnly
                ? 'Locked built-in file — cannot be changed or overwritten'
                : `Save changes (${shortcutPrefix}+S)`
            }
            className="retro-btn-amber px-4 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-55"
          >
            {isReadOnly ? <Lock className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            <span>{isReadOnly ? 'Locked' : 'Save'}</span>
          </button>
          <button
            type="button"
            disabled={isRunning || !canRunNow}
            onClick={() => void triggerRun()}
            className="retro-btn-primary px-4 py-2 text-xs disabled:opacity-50"
            title={
              canRunNow
                ? `Compile and Run (${shortcutPrefix}+Enter)`
                : 'Internet connection required to compile and run this language'
            }
          >
            <Play className="h-3.5 w-3.5" />
            <span>
              {isRunning
                ? 'Running…'
                : isHtml
                ? 'Preview HTML'
                : isJson
                ? 'Validate JSON'
                : detectedFromTxt
                ? `Run as ${detectedFromTxt.label}`
                : 'Compile & Run'}
            </span>
          </button>
        </div>
      </div>

      {!isOnline && (
        <div className="rounded-lg border-[1.5px] border-[#8f5b06] bg-[#f4e8ca] px-4 py-3 text-xs font-medium text-[#3b2500] shadow-[2px_2px_0_rgba(143,91,6,0.2)] dark:border-[#eab347]/50 dark:bg-[#272011] dark:text-[#f4d48c]">
          Offline Mode: HTML, JavaScript, and JSON still run in your browser. Compiling C, C++, Python, TypeScript, SQL, and Bash requires an active internet connection.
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
            {activeFile ? activeFile.file_name : 'No file selected'} · Editor{isReadOnly ? ' · Read-only' : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-[#23201b]/25 bg-[#f2ede0] px-3 py-2.5 dark:border-[#2c3038] dark:bg-[#17191e] sm:gap-2.5 sm:px-4">
          {codeFiles.length > 0 ? (
            <select
              aria-label="Select code file"
              value={activeFile?.id ?? ''}
              onChange={(e) => onSelectFile(Number(e.target.value))}
              className="retro-input w-full max-w-full px-3 py-1.5 font-mono text-xs font-medium sm:w-auto sm:max-w-xs"
            >
              {codeFiles.map((file) => (
                <option key={file.id} value={file.id}>
                  {file.file_name}
                  {file.isReadOnly ? ' (Locked)' : ''}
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
              {detectedFromTxt
                ? `TXT → ${detectedFromTxt.label}`
                : activeFile?.language?.toUpperCase() || 'TEXT'}
              {effectiveLang === 'c'
                ? serverCapabilities
                  ? serverCapabilities.gcc
                    ? ' · GCC ready'
                    : ' · Server unavailable'
                  : ''
                : effectiveLang === 'cpp'
                ? serverCapabilities
                  ? serverCapabilities.gpp
                    ? ' · G++ ready'
                    : ' · Server unavailable'
                  : ''
                : effectiveLang === 'python'
                ? serverCapabilities
                  ? serverCapabilities.python3
                    ? ' · Python 3 ready'
                    : ' · Server unavailable'
                  : ''
                : effectiveLang === 'sql'
                ? serverCapabilities
                  ? serverCapabilities.sql
                    ? ' · SQLite ready'
                    : ' · Server unavailable'
                  : ''
                : effectiveLang === 'shell'
                ? serverCapabilities
                  ? serverCapabilities.bash
                    ? ' · Bash ready'
                    : ' · Server unavailable'
                  : ''
                : effectiveLang === 'typescript'
                ? serverCapabilities
                  ? serverCapabilities.typescript
                    ? ' · TS runtime'
                    : ' · Server unavailable'
                  : ''
                : effectiveLang === 'javascript'
                ? ' · Browser sandbox'
                : effectiveLang === 'json'
                ? ' · Validator'
                : ''}
              {analysis?.needsInput
                ? ` · ${analysis.inputCount} ${analysis.inputCount === 1 ? 'input' : 'inputs'}`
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

        {isReadOnly && activeFile && (
          <div className="flex flex-wrap items-center gap-2 border-b border-[#8f5b06]/30 bg-[#f4e8ca]/75 px-4 py-2 text-xs text-[#4b2f00] dark:border-[#eab347]/30 dark:bg-[#241d0f] dark:text-[#f4d48c]">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              Built-in locked file ({activeFile.subject}) — view and compile only. Use Save copy…, copy it to another folder from My files, or download a copy to edit.
            </span>
          </div>
        )}

        {isTxtFile && activeFile && analysis && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#23201b]/20 bg-[#efe7d5] px-4 py-2.5 text-xs text-[#2d2923] dark:border-[#2c3038] dark:bg-[#1a1d24] dark:text-[#d7d2c7]">
            <div className="flex min-w-0 items-center gap-2">
              <FileCode2 className="h-4 w-4 shrink-0 text-[#8f5b06] dark:text-[#eab347]" />
              <span className="min-w-0">
                {analysis.language !== 'plaintext' ? (
                  <>
                    <strong className="font-semibold text-[#181715] dark:text-[#f0ece2]">
                      Detected {analysis.label}
                    </strong>{' '}
                    ({analysis.confidence} match)
                    {analysis.reasons.length > 0
                      ? ` · ${analysis.reasons.slice(0, 3).join(', ')}`
                      : ''}
                    {` · ${analysis.runtimeLabel}`}
                  </>
                ) : (
                  <span>
                    Plain text file — no executable code syntax detected.
                  </span>
                )}
              </span>
            </div>
            {onConvertTextFile && (
              <button
                type="button"
                onClick={() => onConvertTextFile(activeFile.id)}
                className="retro-btn-secondary shrink-0 px-3 py-1 text-xs"
              >
                {analysis.language !== 'plaintext'
                  ? `Convert to .${analysis.extension}`
                  : 'Analyze / Convert…'}
              </button>
            )}
          </div>
        )}

        {showStdin && (
          <div className="border-b border-[#23201b]/25 bg-[#ebe4d4] px-4 py-3 dark:border-[#2c3038] dark:bg-[#131519]">
            <label className="block font-mono text-xs font-medium text-[#454038] dark:text-[#c7c1b6]">
              <span className="flex flex-wrap items-baseline justify-between gap-2">
                <span>Standard input (passed to scanf / cin / input)</span>
                {analysis?.needsInput && (
                  <span className="text-[11px] text-[#754904] dark:text-[#f4c96b]">
                    {analysis.inputCount} {analysis.inputCount === 1 ? 'value' : 'values'} expected — one per line
                  </span>
                )}
              </span>
              {analysis && analysis.inputPrompts.length > 0 && (
                <div className="mt-1 font-sans text-[11px] text-[#575147] dark:text-[#a39d91]">
                  Detected prompts: {analysis.inputPrompts.join(' · ')}
                </div>
              )}
              <textarea
                rows={Math.min(5, Math.max(2, analysis?.inputCount || 2))}
                value={stdinText}
                onChange={(e) => setStdinText(e.target.value)}
                placeholder={
                  analysis && analysis.inputPrompts.length > 0
                    ? analysis.inputPrompts.map((_, i) => `Value ${i + 1}`).join('\n')
                    : 'Enter input lines here...'
                }
                className="retro-input font-mono mt-1.5 w-full px-3 py-2 text-xs"
              />
            </label>
          </div>
        )}

        {activeFile ? (
          <>
            <div className="retro-screen grid h-[320px] grid-cols-[44px_1fr] sm:h-[400px] sm:grid-cols-[54px_1fr] lg:h-[440px]">
              <div
                ref={gutterRef}
                className={`font-mono overflow-hidden border-r border-[#262a33] bg-[#13161b]/95 py-3 pr-2 text-right text-[#7a756b] select-none sm:py-4 sm:pr-3 ${fontScale.gutter}`}
              >
                {lines.map((_, idx) => (
                  <div key={idx + 1}>{idx + 1}</div>
                ))}
              </div>
              <textarea
                id="code-editor"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                readOnly={isReadOnly}
                value={code}
                onScroll={handleEditorScroll}
                onChange={(e) => {
                  if (!isReadOnly) onChangeText(e.target.value);
                }}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                    e.preventDefault();
                    if (isReadOnly) {
                      onToast(
                        `"${activeFile.file_name}" is a locked built-in file and cannot be changed or updated.`
                      );
                    } else {
                      onSaveEditor();
                    }
                  } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    if (canRunNow) void triggerRun();
                    else onToast('Internet connection required to compile and run this language.');
                  }
                }}
                className={`font-mono h-full w-full resize-none bg-transparent p-3 text-[#f0eadc] caret-[#eab347] outline-none sm:p-4 ${fontScale.editor}`}
                aria-label="Code editor"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#23201b]/25 bg-[#efe9db] px-3 py-2 font-mono text-[11px] text-[#575147] dark:border-[#2c3038] dark:bg-[#14161a] dark:text-[#a39d91] sm:px-4">
              <span>
                Opened at {fileOpenTime} · {lines.length} {lines.length === 1 ? 'line' : 'lines'}
              </span>
              <span>
                {isReadOnly
                  ? `Read-only built-in file · ${shortcutPrefix}+Enter to run`
                  : `${shortcutPrefix}+S to save · ${shortcutPrefix}+Enter to run`}
              </span>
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
        ) : isHtml && runOutput === 'HTML preview updated' ? (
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
