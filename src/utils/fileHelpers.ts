import JSZip from 'jszip';
import type { FileCategory, WorkspaceFile } from '../types/workspace';

export const MAX_WORKSPACE_BYTES = 104857600; // 100 MB

export const FILE_KIND_OPTIONS: Array<[string, string, string]> = [
  ['javascript', 'JavaScript (.js)', 'js'],
  ['typescript', 'TypeScript (.ts)', 'ts'],
  ['python', 'Python (.py)', 'py'],
  ['java', 'Java (.java)', 'java'],
  ['c', 'C (.c)', 'c'],
  ['cpp', 'C++ (.cpp)', 'cpp'],
  ['csharp', 'C# (.cs)', 'cs'],
  ['go', 'Go (.go)', 'go'],
  ['rust', 'Rust (.rs)', 'rs'],
  ['php', 'PHP (.php)', 'php'],
  ['ruby', 'Ruby (.rb)', 'rb'],
  ['swift', 'Swift (.swift)', 'swift'],
  ['kotlin', 'Kotlin (.kt)', 'kt'],
  ['sql', 'SQL (.sql)', 'sql'],
  ['html', 'HTML (.html)', 'html'],
  ['css', 'CSS (.css)', 'css'],
  ['json', 'JSON (.json)', 'json'],
  ['markdown', 'Markdown (.md)', 'md'],
  ['shell', 'Shell (.sh)', 'sh'],
  ['plaintext', 'Plain text (.txt)', 'txt'],
];

const TEXT_EXTENSIONS =
  /\.(html?|css|scss|less|js|mjs|cjs|ts|tsx|jsx|py|pyw|c|h|cc|cpp|hpp|java|sql|txt|md|json|cs|go|rs|php|rb|swift|kt|kts|r|sh|bash|lua|dart|scala|pl|vue|svelte|xml|yaml|yml|csv|env|ini|toml)$/i;

export function fmtSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}

export function timeAgo(date?: string): string {
  if (!date) return 'Just now';
  const diff = Date.now() - new Date(date).getTime();
  const hours = Math.floor(diff / 3600000);
  if (hours < 1) return 'Just now';
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'Yesterday' : `${days} days ago`;
}

export function fileType(name: string): FileCategory {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (['html', 'htm', 'css', 'scss', 'less', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx'].includes(ext)) {
    return 'web';
  }
  if (
    [
      'py', 'pyw', 'c', 'h', 'cc', 'cpp', 'hpp', 'java', 'sql', 'txt', 'cs', 'go',
      'rs', 'php', 'rb', 'swift', 'kt', 'kts', 'r', 'sh', 'bash', 'json', 'md',
      'lua', 'dart', 'scala', 'pl', 'ex', 'exs', 'erl', 'hs', 'ml', 'fs', 'vue',
      'svelte', 'xml', 'yaml', 'yml', 'csv', 'toml',
    ].includes(ext)
  ) {
    return 'code';
  }
  if (ext === 'pdf') return 'pdf';
  if (ext === 'docx' || ext === 'doc') return 'docx';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'heic', 'heif', 'avif'].includes(ext)) {
    return 'image';
  }
  return 'file';
}

export function languageFor(name: string): string {
  const ext = (name.split('.').pop() || '').toLowerCase();
  const map: Record<string, string> = {
    py: 'python',
    pyw: 'python',
    js: 'javascript',
    mjs: 'javascript',
    cjs: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    jsx: 'javascript',
    html: 'html',
    htm: 'html',
    css: 'css',
    scss: 'scss',
    less: 'less',
    sql: 'sql',
    java: 'java',
    c: 'c',
    h: 'c',
    cc: 'cpp',
    cpp: 'cpp',
    hpp: 'cpp',
    cs: 'csharp',
    go: 'go',
    rs: 'rust',
    php: 'php',
    rb: 'ruby',
    swift: 'swift',
    kt: 'kotlin',
    kts: 'kotlin',
    r: 'r',
    sh: 'shell',
    bash: 'shell',
    json: 'json',
    md: 'markdown',
    lua: 'lua',
    dart: 'dart',
    scala: 'scala',
    pl: 'perl',
    vue: 'vue',
    svelte: 'svelte',
    txt: 'plaintext',
  };
  return map[ext] || 'plaintext';
}

export function isEditableTextFile(file: WorkspaceFile): boolean {
  if (file.file_type === 'image' || file.file_type === 'png') return false;
  if (file.mime_type?.startsWith('image/')) return false;
  if (typeof file.content === 'string' && file.content.startsWith('data:')) return false;
  return true;
}

export async function readUploadContent(file: File): Promise<string> {
  if (file.type.startsWith('text/') || TEXT_EXTENSIONS.test(file.name)) {
    if (typeof file.text === 'function') {
      return file.text();
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(reader.error || new Error('File read failed'));
      reader.readAsText(file);
    });
  }

  // Treat small files without an explicit binary MIME type as text if they contain no null bytes
  if (
    (!file.type || file.type === 'application/octet-stream') &&
    file.size <= 2 * 1024 * 1024 &&
    typeof file.arrayBuffer === 'function'
  ) {
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let isBinary = false;
      const sampleLen = Math.min(bytes.length, 4096);
      for (let i = 0; i < sampleLen; i++) {
        if (bytes[i] === 0) {
          isBinary = true;
          break;
        }
      }
      if (!isBinary) {
        return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      }
    } catch {
      // Fall back to DataURL below
    }
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error || new Error('File read failed'));
    reader.readAsDataURL(file);
  });
}

export function hasDraggedFiles(transfer: DataTransfer | null | undefined): boolean {
  if (!transfer) return false;
  const types = Array.from(transfer.types || []).map((t) => t.toLowerCase());
  if (
    types.includes('files') ||
    types.includes('application/x-moz-file') ||
    types.includes('public.file-url')
  ) {
    return true;
  }
  if (transfer.items && transfer.items.length > 0) {
    for (let i = 0; i < transfer.items.length; i++) {
      if (transfer.items[i].kind === 'file') {
        return true;
      }
    }
  }
  return Boolean(transfer.files && transfer.files.length > 0);
}

export function extractDroppedFiles(transfer: DataTransfer | null | undefined): File[] {
  if (!transfer) return [];
  if (transfer.files && transfer.files.length > 0) {
    return Array.from(transfer.files);
  }
  const files: File[] = [];
  if (transfer.items && transfer.items.length > 0) {
    for (let i = 0; i < transfer.items.length; i++) {
      const item = transfer.items[i];
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
  }
  return files;
}

export function isDroppedLink(transfer: DataTransfer | null | undefined): boolean {
  if (!transfer) return false;
  const types = Array.from(transfer.types || []).map((type) => type.toLowerCase());
  if (types.includes('text/uri-list')) return true;
  try {
    const plain = transfer.getData('text/plain')?.trim() || '';
    if (/^https?:\/\//i.test(plain)) return true;
    const html = transfer.getData('text/html') || '';
    return /<a\b[^>]*href\s*=\s*["']?https?:\/\//i.test(html);
  } catch {
    return false;
  }
}

export function fileBlob(file: WorkspaceFile): Blob {
  if (typeof file.content === 'string' && file.content.startsWith('data:')) {
    const [header, encoded] = file.content.split(',');
    const mime = header.match(/data:([^;]+)/)?.[1] || file.mime_type || 'application/octet-stream';
    const binary = atob(encoded || '');
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }
  return new Blob([file.content || ''], { type: file.mime_type || 'text/plain' });
}

export async function fetchFileBlob(file: WorkspaceFile): Promise<Blob> {
  if (file.assetUrl && !file.content?.startsWith('data:')) {
    try {
      const response = await fetch(file.assetUrl);
      if (response.ok) {
        return await response.blob();
      }
    } catch {
      // Fall back to in-memory content blob when offline or uncached.
    }
  }
  return fileBlob(file);
}

export async function extractDocxTextFromDataUrl(dataUrl: string): Promise<string | null> {
  if (!dataUrl.startsWith('data:')) return null;
  try {
    const [, encoded] = dataUrl.split(',');
    if (!encoded) return null;
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const zip = await JSZip.loadAsync(bytes);
    const docXmlFile = zip.file('word/document.xml');
    if (!docXmlFile) return null;
    const xmlText = await docXmlFile.async('string');
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
    const paragraphs = Array.from(xmlDoc.getElementsByTagName('w:p'));
    if (paragraphs.length === 0) {
      const allText = Array.from(xmlDoc.getElementsByTagName('w:t'))
        .map((n) => n.textContent || '')
        .join(' ')
        .trim();
      return allText || null;
    }
    const lines = paragraphs
      .map((p) =>
        Array.from(p.getElementsByTagName('w:t'))
          .map((t) => t.textContent || '')
          .join('')
      )
      .map((line) => line.replace(/\s+$/, ''));
    return lines.join('\n').trim() || null;
  } catch {
    return null;
  }
}
