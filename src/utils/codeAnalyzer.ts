import { isCodeStudioFile } from './fileHelpers';
import type { WorkspaceFile } from '../types/workspace';

export type RunnableMode = 'server' | 'browser' | 'preview' | 'none';
export type DetectionConfidence = 'high' | 'medium' | 'low';

export interface CodeAnalysisResult {
  language: string;
  label: string;
  extension: string;
  mimeType: string;
  confidence: DetectionConfidence;
  score: number;
  isCode: boolean;
  reasons: string[];
  alternatives: Array<{ language: string; label: string; score: number }>;
  runnableMode: RunnableMode;
  runtimeLabel: string;
  needsInput: boolean;
  inputCount: number;
  inputPrompts: string[];
}

interface LanguageSpec {
  id: string;
  label: string;
  extension: string;
  mimeType: string;
  runnableMode: RunnableMode;
  runtimeLabel: string;
}

export const LANGUAGE_SPECS: Record<string, LanguageSpec> = {
  c: {
    id: 'c',
    label: 'C',
    extension: 'c',
    mimeType: 'text/x-c',
    runnableMode: 'server',
    runtimeLabel: 'GCC Compiler (server)',
  },
  cpp: {
    id: 'cpp',
    label: 'C++',
    extension: 'cpp',
    mimeType: 'text/x-c++src',
    runnableMode: 'server',
    runtimeLabel: 'G++ Compiler (server)',
  },
  python: {
    id: 'python',
    label: 'Python',
    extension: 'py',
    mimeType: 'text/x-python',
    runnableMode: 'server',
    runtimeLabel: 'Python 3 runtime (server)',
  },
  javascript: {
    id: 'javascript',
    label: 'JavaScript',
    extension: 'js',
    mimeType: 'text/javascript',
    runnableMode: 'browser',
    runtimeLabel: 'JavaScript sandbox (browser)',
  },
  typescript: {
    id: 'typescript',
    label: 'TypeScript',
    extension: 'ts',
    mimeType: 'text/typescript',
    runnableMode: 'server',
    runtimeLabel: 'TypeScript + Node (server)',
  },
  java: {
    id: 'java',
    label: 'Java',
    extension: 'java',
    mimeType: 'text/x-java-source',
    runnableMode: 'none',
    runtimeLabel: 'Edit & view only (no Java runtime installed)',
  },
  csharp: {
    id: 'csharp',
    label: 'C#',
    extension: 'cs',
    mimeType: 'text/x-csharp',
    runnableMode: 'none',
    runtimeLabel: 'Edit & view only (no .NET runtime installed)',
  },
  html: {
    id: 'html',
    label: 'HTML',
    extension: 'html',
    mimeType: 'text/html',
    runnableMode: 'preview',
    runtimeLabel: 'Live HTML preview (browser)',
  },
  css: {
    id: 'css',
    label: 'CSS',
    extension: 'css',
    mimeType: 'text/css',
    runnableMode: 'none',
    runtimeLabel: 'Stylesheet (preview inside an HTML page)',
  },
  sql: {
    id: 'sql',
    label: 'SQL',
    extension: 'sql',
    mimeType: 'application/sql',
    runnableMode: 'server',
    runtimeLabel: 'SQLite 3 engine (server)',
  },
  shell: {
    id: 'shell',
    label: 'Shell / Bash',
    extension: 'sh',
    mimeType: 'text/x-shellscript',
    runnableMode: 'server',
    runtimeLabel: 'Bash shell runtime (server)',
  },
  php: {
    id: 'php',
    label: 'PHP',
    extension: 'php',
    mimeType: 'application/x-httpd-php',
    runnableMode: 'none',
    runtimeLabel: 'Edit & view only (no PHP runtime installed)',
  },
  json: {
    id: 'json',
    label: 'JSON',
    extension: 'json',
    mimeType: 'application/json',
    runnableMode: 'browser',
    runtimeLabel: 'JSON validator & formatter (browser)',
  },
  markdown: {
    id: 'markdown',
    label: 'Markdown',
    extension: 'md',
    mimeType: 'text/markdown',
    runnableMode: 'preview',
    runtimeLabel: 'Markdown preview (browser)',
  },
  plaintext: {
    id: 'plaintext',
    label: 'Plain text',
    extension: 'txt',
    mimeType: 'text/plain',
    runnableMode: 'none',
    runtimeLabel: 'Not executable code',
  },
};

export function getLanguageSpec(language: string): LanguageSpec {
  const key = (language || 'plaintext').toLowerCase();
  return LANGUAGE_SPECS[key] || {
    id: key,
    label: key.toUpperCase(),
    extension: key === 'plaintext' ? 'txt' : key,
    mimeType: 'text/plain',
    runnableMode: 'none',
    runtimeLabel: 'Edit & view only',
  };
}

export function isServerRunnableLanguage(language: string): boolean {
  return ['c', 'cpp', 'python', 'typescript', 'sql', 'shell'].includes(
    (language || '').toLowerCase()
  );
}

export function isLanguageRunnable(language: string): boolean {
  return getLanguageSpec(language).runnableMode !== 'none';
}

export function isHtmlPreviewFile(file: Pick<WorkspaceFile, 'file_name' | 'language'> | null): boolean {
  if (!file) return false;
  return file.language === 'html' || /\.html?$/i.test(file.file_name || '');
}

export function isTextFileCandidate(file: WorkspaceFile | null | undefined): boolean {
  if (!file || !isCodeStudioFile(file)) return false;
  const name = (file.file_name || '').toLowerCase();
  if (name.endsWith('.txt') || name.endsWith('.text') || name.endsWith('.log')) {
    return true;
  }
  return file.language === 'plaintext' && (file.file_type === 'code' || file.file_type === 'file');
}

export function buildConvertedFileName(originalName: string, targetLanguage: string): string {
  const spec = getLanguageSpec(targetLanguage);
  const trimmed = (originalName || 'converted').trim();
  const dotIdx = trimmed.lastIndexOf('.');
  const stem = dotIdx > 0 ? trimmed.slice(0, dotIdx) : trimmed;
  return `${stem || 'converted'}.${spec.extension}`;
}

/**
 * Remove C-style block & line comments while preserving string literals so
 * banner comments like "GDB online ... C, C++, Python, Java, PHP" never skew detection.
 */
function stripCStyleComments(source: string): string {
  let out = '';
  let i = 0;
  const len = source.length;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inBlock = false;
  let inLine = false;

  while (i < len) {
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : '';

    if (inBlock) {
      if (ch === '*' && next === '/') {
        inBlock = false;
        out += ' ';
        i += 2;
      } else {
        if (ch === '\n') out += '\n';
        i += 1;
      }
      continue;
    }

    if (inLine) {
      if (ch === '\n') {
        inLine = false;
        out += '\n';
      }
      i += 1;
      continue;
    }

    if (inSingle) {
      out += ch;
      if (ch === '\\' && next) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === "'") inSingle = false;
      i += 1;
      continue;
    }

    if (inDouble) {
      out += ch;
      if (ch === '\\' && next) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === '"') inDouble = false;
      i += 1;
      continue;
    }

    if (inTemplate) {
      out += ch;
      if (ch === '\\' && next) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === '`') inTemplate = false;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlock = true;
      i += 2;
      continue;
    }
    if (ch === '/' && next === '/') {
      inLine = true;
      i += 2;
      continue;
    }
    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    else if (ch === '`') inTemplate = true;

    out += ch;
    i += 1;
  }
  return out;
}

function stripHashComments(source: string): string {
  return source
    .split('\n')
    .map((line) => {
      if (/^\s*#(include|define|ifdef|ifndef|endif|pragma|if|else|elif|undef|!)/.test(line)) {
        return line;
      }
      return line.replace(/^\s*#.*$/, '');
    })
    .join('\n');
}

function detectInputDetails(
  codeNoComments: string,
  language: string
): { needsInput: boolean; inputCount: number; inputPrompts: string[] } {
  const prompts: string[] = [];
  let inputCount = 0;

  if (language === 'c' || language === 'cpp') {
    const scanfFmtRegex = /\bscanf(?:_s)?\s*\(\s*"([^"\\]*(?:\\.[^"\\]*)*)"/g;
    let sm: RegExpExecArray | null;
    while ((sm = scanfFmtRegex.exec(codeNoComments)) !== null) {
      const fmt = sm[1].replace(/%%/g, '');
      const specs = fmt.match(/%(?!\*)[0-9.*hljztL]*(?:\[[^\]]+\]|[a-zA-Z])/g);
      inputCount += specs && specs.length > 0 ? specs.length : 1;
    }
    const lineInputMatches = codeNoComments.match(/\b(fgets|gets|getchar)\s*\(/g);
    if (lineInputMatches) inputCount += lineInputMatches.length;

    const cinMatches = codeNoComments.match(/\b(?:std::)?cin\s*>>/g);
    if (cinMatches) inputCount += cinMatches.length;

    const getlineMatches = codeNoComments.match(/\b(?:std::)?getline\s*\(/g);
    if (getlineMatches) inputCount += getlineMatches.length;

    const promptRegex =
      /(?:printf\s*\(\s*"([^"\\]*(?:\\.[^"\\]*)*)"|(?:std::)?cout\s*<<\s*"([^"\\]*(?:\\.[^"\\]*)*)")/g;
    let m: RegExpExecArray | null;
    while ((m = promptRegex.exec(codeNoComments)) !== null) {
      const raw = (m[1] || m[2] || '').replace(/\\n/g, ' ').replace(/\\t/g, ' ').trim();
      if (
        raw.length >= 3 &&
        raw.length <= 90 &&
        /(:|\?|enter\b|input\b|select\b|choose\b|choice\b|type\b|rating\b|grade\b|number\b|amount\b|name\b)/i.test(
          raw
        ) &&
        !raw.includes('%')
      ) {
        if (!prompts.includes(raw) && prompts.length < 8) {
          prompts.push(raw);
        }
      }
    }
  } else if (language === 'python') {
    const inputRegex = /\binput\s*\(\s*(?:f?["']([^"']*)["'])?\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = inputRegex.exec(codeNoComments)) !== null) {
      inputCount += 1;
      const raw = (m[1] || '').trim();
      if (raw && !prompts.includes(raw) && prompts.length < 8) {
        prompts.push(raw);
      }
    }
    if (/\bsys\.stdin\b/.test(codeNoComments) && inputCount === 0) {
      inputCount = 1;
    }
  } else if (language === 'shell') {
    const readMatches = codeNoComments.match(/\bread\s+(?:-[a-zA-Z]+\s+)*(?:"([^"]*)"\s*)?\w+/g);
    if (readMatches) {
      inputCount += readMatches.length;
      readMatches.forEach((rm) => {
        const pm = rm.match(/-p\s+"([^"]+)"/);
        if (pm?.[1] && prompts.length < 8) prompts.push(pm[1].trim());
      });
    }
  }

  return {
    needsInput: inputCount > 0,
    inputCount,
    inputPrompts: prompts,
  };
}

export function analyzeTextAsCode(content: string, fileName = ''): CodeAnalysisResult {
  const raw = (content || '').replace(/^\uFEFF/, '');
  const trimmed = raw.trim();

  if (!trimmed) {
    const spec = LANGUAGE_SPECS.plaintext;
    return {
      language: spec.id,
      label: spec.label,
      extension: spec.extension,
      mimeType: spec.mimeType,
      confidence: 'low',
      score: 0,
      isCode: false,
      reasons: ['File is empty'],
      alternatives: [],
      runnableMode: spec.runnableMode,
      runtimeLabel: spec.runtimeLabel,
      needsInput: false,
      inputCount: 0,
      inputPrompts: [],
    };
  }

  // Exact JSON check first when starting with { or [
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed !== null && typeof parsed === 'object') {
        const spec = LANGUAGE_SPECS.json;
        return {
          language: spec.id,
          label: spec.label,
          extension: spec.extension,
          mimeType: spec.mimeType,
          confidence: 'high',
          score: 14,
          isCode: true,
          reasons: ['Valid JSON syntax'],
          alternatives: [],
          runnableMode: spec.runnableMode,
          runtimeLabel: spec.runtimeLabel,
          needsInput: false,
          inputCount: 0,
          inputPrompts: [],
        };
      }
    } catch {
      // Not valid JSON — keep analyzing
    }
  }

  const noCComments = stripCStyleComments(trimmed);
  const code = stripHashComments(noCComments);

  const scores: Record<string, number> = {};
  const reasons: Record<string, string[]> = {};
  const add = (lang: string, pts: number, reason: string) => {
    scores[lang] = (scores[lang] || 0) + pts;
    if (!reasons[lang]) reasons[lang] = [];
    if (!reasons[lang].includes(reason) && reasons[lang].length < 5) {
      reasons[lang].push(reason);
    }
  };

  // --- Shebangs ---
  if (/^#!.*\bpython3?\b/.test(trimmed)) add('python', 12, 'Python shebang');
  if (/^#!.*\b(?:ba|z|da)?sh\b/.test(trimmed)) add('shell', 12, 'Shell shebang');
  if (/^#!.*\bnode\b/.test(trimmed)) add('javascript', 12, 'Node.js shebang');

  // --- PHP ---
  if (/<\?php\b/.test(trimmed)) add('php', 14, '<?php opening tag');
  if (/\becho\s+["'$]/.test(noCComments) && /\$[a-zA-Z_]\w*\s*=/.test(noCComments)) {
    add('php', 6, 'PHP $variables & echo');
  }

  // --- HTML ---
  if (/<!doctype\s+html>/i.test(trimmed)) add('html', 14, '<!DOCTYPE html>');
  if (/<html[\s>]/i.test(trimmed)) add('html', 8, '<html> root tag');
  if (/<(head|body)[\s>]/i.test(trimmed)) add('html', 5, '<head>/<body> tag');
  if (/<\/(div|section|header|main|footer|p|h[1-6]|ul|li|table|form|span|button)>/i.test(trimmed)) {
    add('html', 5, 'HTML markup tags');
  }
  if (/<(script|style|link|meta)[\s>]/i.test(trimmed)) add('html', 4, 'HTML document element');

  // --- C & C++ ---
  if (/#include\s*<(stdio|stdlib|string|math|ctype|stdbool|time|limits|conio)\.h>/.test(noCComments)) {
    add('c', 9, '#include <stdio.h> / C header');
    add('cpp', 2, 'C standard header');
  }
  if (/#include\s*<(iostream|fstream|sstream|vector|string|map|set|algorithm|cmath|iomanip|bits\/stdc\+\+\.h)>/.test(noCComments)) {
    add('cpp', 11, 'C++ STL header (<iostream>/<vector>)');
  }
  if (/\busing\s+namespace\s+std\s*;/.test(code)) add('cpp', 9, 'using namespace std;');
  if (/\bstd::(cout|cin|cerr|endl|string|vector|map)\b/.test(code)) add('cpp', 8, 'std:: namespace usage');
  if (/\bcout\s*<</.test(code)) add('cpp', 7, 'cout << stream output');
  if (/\bcin\s*>>/.test(code)) add('cpp', 7, 'cin >> stream input');
  if (/\b(printf|fprintf|sprintf)\s*\(/.test(code)) add('c', 6, 'printf() output');
  if (/\b(scanf|scanf_s|fgets|getchar)\s*\(/.test(code)) add('c', 6, 'scanf() / stdio input');
  if (/\b(int|void)\s+main\s*\([^)]*\)\s*\{/.test(code)) {
    add('c', 6, 'int main() entry point');
    add('cpp', 5, 'int main() entry point');
  }
  if (/#define\s+[A-Z_][A-Z0-9_]*\b/.test(noCComments)) {
    add('c', 4, '#define macro');
    add('cpp', 3, '#define macro');
  }
  if (/\b(malloc|calloc|realloc|free|sizeof)\s*\(/.test(code)) add('c', 4, 'C memory operator');
  if (/\breturn\s+0\s*;/.test(code)) {
    add('c', 2, 'return 0;');
    add('cpp', 2, 'return 0;');
  }
  if (/\b(struct|typedef)\s+\w+/.test(code) && /;/.test(code)) {
    add('c', 3, 'struct / typedef');
    add('cpp', 2, 'struct / typedef');
  }
  if (/\b(nullptr|template\s*<|public:|private:|protected:)\b/.test(code)) {
    add('cpp', 6, 'C++ class/template syntax');
  }
  if (/\b(float|double|int|char)\s+[a-zA-Z_]\w*\s*(=\s*[^;]+|,\s*[a-zA-Z_]\w*|\[\d+\])\s*;/.test(code)) {
    add('c', 3, 'Typed C declarations');
  }

  // --- Java ---
  if (/\bpublic\s+class\s+[A-Z]\w*/.test(code)) add('java', 10, 'public class declaration');
  if (/\bpublic\s+static\s+void\s+main\s*\(\s*String\s*\[\s*\]/.test(code)) {
    add('java', 12, 'public static void main(String[])');
  }
  if (/\bSystem\.(out|err)\.print(?:ln|f)?\s*\(/.test(code)) add('java', 9, 'System.out.println()');
  if (/\bimport\s+java\.(util|io|lang|math)\./.test(code)) add('java', 9, 'import java.*');
  if (/\bnew\s+Scanner\s*\(\s*System\.in\s*\)/.test(code)) add('java', 8, 'Scanner(System.in)');

  // --- C# ---
  if (/\busing\s+System(?:\.[A-Z]\w*)*\s*;/.test(code)) add('csharp', 10, 'using System;');
  if (/\bConsole\.(WriteLine|Write|ReadLine)\s*\(/.test(code)) add('csharp', 9, 'Console.WriteLine()');
  if (/\bnamespace\s+[A-Z]\w*\s*\{/.test(code)) add('csharp', 6, 'namespace declaration');

  // --- Python ---
  const hasCBraces = /\b(int|void)\s+main\s*\(/.test(code) || /#include\s*</.test(noCComments);
  if (!hasCBraces) {
    if (/^\s*def\s+[a-zA-Z_]\w*\s*\([^)]*\)\s*(?:->\s*[^:]+)?:/m.test(code)) {
      add('python', 8, 'def function():');
    }
    if (/^\s*if\s+__name__\s*==\s*["']__main__["']\s*:/m.test(code)) {
      add('python', 12, 'if __name__ == "__main__":');
    }
    if (/^\s*(from\s+[\w.]+\s+import|import\s+[\w.]+(?:\s+as\s+\w+)?)\s*$/m.test(code)) {
      add('python', 6, 'Python import statement');
    }
    if (/^\s*elif\s+.+:\s*$/m.test(code)) add('python', 6, 'elif block');
    if (/\bprint\s*\([^)]*\)/.test(code) && !/;\s*$/m.test(code)) add('python', 5, 'print() call');
    if (/\binput\s*\(/.test(code) && !/;\s*$/m.test(code)) add('python', 4, 'input() call');
    if (/^\s*(for|while)\s+.+:\s*$/m.test(code)) add('python', 4, 'Python loop header');
    if (/\brange\s*\(\s*\d/.test(code) && !/;/.test(code)) add('python', 3, 'range()');
  }

  // --- JavaScript & TypeScript ---
  if (/\bconsole\.(log|error|warn|table|info)\s*\(/.test(code)) {
    add('javascript', 7, 'console.log()');
    add('typescript', 4, 'console.log()');
  }
  if (/\b(const|let|var)\s+[a-zA-Z_$][\w$]*\s*[:=]/.test(code)) {
    add('javascript', 4, 'const / let declaration');
    add('typescript', 3, 'const / let declaration');
  }
  if (/\bfunction\s+[a-zA-Z_$][\w$]*\s*\(/.test(code) && /\{/.test(code)) {
    add('javascript', 4, 'function declaration');
    add('typescript', 3, 'function declaration');
  }
  if (/=>\s*[\{(]/.test(code)) {
    add('javascript', 4, 'Arrow function (=>)');
    add('typescript', 4, 'Arrow function (=>)');
  }
  if (/\b(document|window)\.(getElementById|querySelector|addEventListener|location)/.test(code)) {
    add('javascript', 6, 'Browser DOM API');
  }
  if (/\b(require\s*\(|module\.exports|export\s+(default|const|function))/.test(code)) {
    add('javascript', 5, 'JS module syntax');
    add('typescript', 4, 'Module syntax');
  }
  if (/\b(interface|type)\s+[A-Z]\w*\s*(?:<[^>]+>)?\s*[={]/.test(code)) {
    add('typescript', 8, 'TypeScript interface/type');
  }
  if (/:\s*(string|number|boolean|unknown|never|void|Record<|Array<)\b/.test(code)) {
    add('typescript', 7, 'Type annotations');
  }
  if (/\bas\s+(const|string|number|boolean|unknown)\b/.test(code)) {
    add('typescript', 4, 'Type assertion (as)');
  }

  // --- CSS ---
  if (
    !scores.html &&
    !scores.c &&
    !scores.cpp &&
    !scores.java &&
    !scores.javascript &&
    /([.#a-zA-Z][^{};]*)\s*\{\s*[a-z-]+\s*:\s*[^;{}]+;/m.test(noCComments)
  ) {
    add('css', 9, 'CSS selector & property rules');
  }
  if (/@(media|keyframes|import\s+url|font-face)\b/.test(noCComments)) {
    add('css', 7, 'CSS @-rule');
  }
  if (/\b(background-color|font-family|display\s*:\s*(flex|grid)|margin|padding|border-radius)\s*:/.test(noCComments)) {
    add('css', 5, 'CSS layout properties');
  }

  // --- SQL ---
  if (/\bSELECT\b[\s\S]{1,160}\bFROM\b/i.test(noCComments)) add('sql', 10, 'SELECT ... FROM');
  if (/\bCREATE\s+(TABLE|VIEW|INDEX|DATABASE)\b/i.test(noCComments)) add('sql', 9, 'CREATE TABLE');
  if (/\bINSERT\s+INTO\b/i.test(noCComments)) add('sql', 8, 'INSERT INTO');
  if (/\b(UPDATE\s+\w+\s+SET|DELETE\s+FROM|ALTER\s+TABLE|DROP\s+TABLE)\b/i.test(noCComments)) {
    add('sql', 8, 'SQL DDL/DML statement');
  }
  if (/\b(PRIMARY\s+KEY|FOREIGN\s+KEY|GROUP\s+BY|ORDER\s+BY|INNER\s+JOIN|LEFT\s+JOIN)\b/i.test(noCComments)) {
    add('sql', 4, 'SQL clause');
  }

  // --- Shell / Bash ---
  if (!scores.php && !scores.c && !scores.cpp && !scores.python) {
    if (/^\s*(if\s+\[|for\s+\w+\s+in\b|while\s+\[)/m.test(code) && /\b(then|fi|done)\b/.test(code)) {
      add('shell', 9, 'Bash control block (then/fi/done)');
    }
    if (/^\s*echo\s+["']?[^;]+$/m.test(code) && /\$\{?[a-zA-Z_]\w*\}?/.test(code)) {
      add('shell', 6, 'Shell echo & $variable');
    }
    if (/^\s*(export\s+\w+=|chmod\s+|mkdir\s+-p|grep\s+|awk\s+|sed\s+)/m.test(code)) {
      add('shell', 5, 'Shell command syntax');
    }
  }

  // --- Markdown (only if nothing else looks like code) ---
  const maxCodeScore = Math.max(0, ...Object.values(scores));
  if (maxCodeScore < 5) {
    const mdHeadings = (trimmed.match(/^#{1,6}\s+\S/gm) || []).length;
    const mdBullets = (trimmed.match(/^[-*+]\s+\S/gm) || []).length;
    const mdCodeFence = /```[\s\S]*```/.test(trimmed);
    const mdLinks = /\[[^\]]+\]\(https?:\/\/[^)]+\)/.test(trimmed);
    if (mdCodeFence) add('markdown', 5, 'Fenced code block');
    if (mdHeadings >= 2) add('markdown', 5, 'Markdown headings');
    if (mdLinks) add('markdown', 4, 'Markdown link');
    if (mdHeadings >= 1 && mdBullets >= 3) add('markdown', 4, 'Headings & bullet list');
  }

  // Rank candidates
  const ranked = Object.entries(scores)
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1]);

  // Guard against plain index/prose lists like "1. activity01_electric_bill.c"
  const top = ranked[0];
  const minThreshold = 6;

  if (!top || top[1] < minThreshold) {
    const spec = LANGUAGE_SPECS.plaintext;
    return {
      language: spec.id,
      label: spec.label,
      extension: spec.extension,
      mimeType: spec.mimeType,
      confidence: 'low',
      score: top ? top[1] : 0,
      isCode: false,
      reasons: ['No strong programming syntax detected'],
      alternatives: ranked.slice(0, 2).map(([lang, score]) => ({
        language: lang,
        label: getLanguageSpec(lang).label,
        score,
      })),
      runnableMode: spec.runnableMode,
      runtimeLabel: spec.runtimeLabel,
      needsInput: false,
      inputCount: 0,
      inputPrompts: [],
    };
  }

  const [bestLang, bestScore] = top;
  const spec = getLanguageSpec(bestLang);
  const secondScore = ranked[1]?.[1] || 0;
  const confidence: DetectionConfidence =
    bestScore >= 12 || (bestScore >= 9 && bestScore - secondScore >= 4)
      ? 'high'
      : bestScore >= 7
      ? 'medium'
      : 'low';

  const inputDetails = detectInputDetails(code, bestLang);

  // Use filename hint only as a sanity note if already matching
  const extHint = (fileName.split('.').pop() || '').toLowerCase();
  const topReasons = [...(reasons[bestLang] || [])];
  if (extHint === spec.extension && topReasons.length < 5) {
    topReasons.unshift(`.${extHint} file extension`);
  }

  return {
    language: spec.id,
    label: spec.label,
    extension: spec.extension,
    mimeType: spec.mimeType,
    confidence,
    score: bestScore,
    isCode: bestLang !== 'plaintext' && bestLang !== 'markdown',
    reasons: topReasons.slice(0, 4),
    alternatives: ranked
      .slice(1, 3)
      .filter(([, s]) => s >= 5)
      .map(([lang, score]) => ({
        language: lang,
        label: getLanguageSpec(lang).label,
        score,
      })),
    runnableMode: spec.runnableMode,
    runtimeLabel: spec.runtimeLabel,
    needsInput: inputDetails.needsInput,
    inputCount: inputDetails.inputCount,
    inputPrompts: inputDetails.inputPrompts,
  };
}
