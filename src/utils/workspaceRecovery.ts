import {
  DEFAULT_WORKSPACE,
  openWorkspaceDb,
  readWorkspaceFromDb,
  reconcileBuiltInWorkspaceFiles,
} from './storage';
import { ensureCoreSubjects } from './it111Portals';
import { fileType, languageFor } from './fileHelpers';
import { isValidSeasonalTheme } from './seasonalThemes';
import type {
  ActivityEntry,
  CustomFolder,
  DeviceConnection,
  FileCategory,
  Subject,
  UserProfile,
  WorkspaceData,
  WorkspaceFile,
} from '../types/workspace';

const VALID_FILE_CATEGORIES = new Set<FileCategory>([
  'code',
  'web',
  'pdf',
  'docx',
  'image',
  'png',
  'file',
]);

const VALID_COVER_ACCENTS = new Set<NonNullable<UserProfile['coverAccent']>>([
  'blue',
  'amber',
  'emerald',
  'slate',
]);

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif|avif|bmp);base64,/i;
const SAFE_PDF_DATA_URL_RE = /^data:application\/pdf(?:;[^,]*)?,/i;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanString(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== 'string') return fallback;
  return value.replace(/\u0000/g, '').slice(0, maxLen);
}

function hasUnsafePathChars(value: string): boolean {
  return value.includes('..') || value.includes('\\') || /[\u0000-\u001f\u007f]/.test(value);
}

function isSameOriginAssetHttpUrl(value: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const parsed = new URL(value);
    if (parsed.origin !== window.location.origin) return false;
    if (hasUnsafePathChars(parsed.pathname)) return false;
    return parsed.pathname.includes('/assets/') || parsed.pathname.includes('/src/assets/');
  } catch {
    return false;
  }
}

export function isSafeAssetUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 1024 || trimmed.startsWith('//') || hasUnsafePathChars(trimmed)) {
    return false;
  }
  if (
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('./assets/') ||
    trimmed.startsWith('assets/') ||
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('./src/assets/')
  ) {
    return true;
  }
  return isSameOriginAssetHttpUrl(trimmed);
}

export function isSafePdfUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (SAFE_PDF_DATA_URL_RE.test(trimmed)) return true;
  if (trimmed.length > 1024 || trimmed.startsWith('//') || hasUnsafePathChars(trimmed)) {
    return false;
  }
  if (trimmed.startsWith('/') || trimmed.startsWith('./') || trimmed.startsWith('assets/')) {
    return true;
  }
  if (typeof window !== 'undefined') {
    try {
      const parsed = new URL(trimmed);
      return (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        parsed.origin === window.location.origin &&
        !hasUnsafePathChars(parsed.pathname)
      );
    } catch {
      return false;
    }
  }
  return false;
}

export function resolveAssetUrl(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (SAFE_PDF_DATA_URL_RE.test(trimmed)) return trimmed;
  if (!isSafePdfUrl(trimmed) && !isSafeAssetUrl(trimmed)) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/src/')) return trimmed;
  const relative = trimmed.replace(/^(?:\.\/|\/)+/, '');
  if (typeof document !== 'undefined' && document.baseURI) {
    try {
      return new URL(relative, document.baseURI).href;
    } catch {
      // Fall back to BASE_URL resolution below.
    }
  }
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${relative}`;
}

export function resolveApiUrl(endpoint: string): string {
  const clean = endpoint.replace(/^\/+/, '');
  if (typeof document !== 'undefined' && document.baseURI) {
    try {
      return new URL(clean, document.baseURI).href;
    } catch {
      // Fall back to root-relative path.
    }
  }
  return `/${clean}`;
}

export function isSafeAvatarUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (SAFE_IMAGE_DATA_URL_RE.test(trimmed)) return true;
  if (isSafeAssetUrl(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function repairCorruptedLocalStorage(): number {
  if (typeof window === 'undefined') return 0;
  let repaired = 0;

  const arrayKeys = [
    'campus_subjects',
    'campus_files',
    'campus_deleted_builtins',
    'campus_activity',
    'campus_devices',
    'campus_folders',
  ];
  const stringKeys = ['campus_theme', 'campus_seasonal_theme', 'campus_background'];

  const inspectKey = (key: string, validator: (parsed: unknown) => boolean) => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return;
      const parsed: unknown = JSON.parse(raw);
      if (!validator(parsed)) {
        window.localStorage.removeItem(key);
        repaired += 1;
      }
    } catch {
      try {
        window.localStorage.removeItem(key);
        repaired += 1;
      } catch {
        // Ignore storage write errors in restricted browsing modes.
      }
    }
  };

  arrayKeys.forEach((key) => inspectKey(key, (val) => Array.isArray(val)));
  stringKeys.forEach((key) => inspectKey(key, (val) => typeof val === 'string'));
  inspectKey('campus_profile', (val) => isPlainObject(val));
  inspectKey('campus_font_size', (val) => typeof val === 'number' && Number.isFinite(val));
  inspectKey('fcm_security_events_v1', (val) => Array.isArray(val));
  inspectKey('fcm_autobackup_snapshots_v1', (val) => Array.isArray(val));
  inspectKey('fcm_shutdown_backup_v1', (val) => val === null || isPlainObject(val));
  inspectKey(
    'fcm_local_account',
    (val) =>
      val === null ||
      (isPlainObject(val) &&
        typeof val.email === 'string' &&
        typeof val.salt === 'string' &&
        typeof val.digest === 'string')
  );

  return repaired;
}

export async function repairCorruptedIndexedDb(): Promise<boolean> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return false;
  let db: IDBDatabase | null = null;
  try {
    db = await openWorkspaceDb();
    const record = await readWorkspaceFromDb(db);
    if (record !== null && !isPlainObject(record)) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db!.transaction('workspace', 'readwrite');
          tx.objectStore('workspace').delete('main');
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      });
      return true;
    }
    return false;
  } catch {
    try {
      indexedDB.deleteDatabase('campusos-workspace');
      return true;
    } catch {
      return false;
    }
  } finally {
    db?.close();
  }
}

function sanitizeUser(raw: unknown): { user: UserProfile; repaired: boolean } {
  const defaults = DEFAULT_WORKSPACE.user;
  if (!isPlainObject(raw)) {
    return { user: { ...defaults }, repaired: true };
  }
  let repaired = false;
  const pick = (key: keyof UserProfile, fallback: string, maxLen: number): string => {
    const val = raw[key];
    if (val === undefined) return fallback;
    if (typeof val !== 'string') {
      repaired = true;
      return fallback;
    }
    const cleaned = cleanString(val, fallback, maxLen);
    if (cleaned !== val) repaired = true;
    return cleaned;
  };

  const user: UserProfile = {
    first_name: pick('first_name', defaults.first_name, 80).trim() || defaults.first_name,
    last_name: pick('last_name', defaults.last_name, 80).trim() || defaults.last_name,
    middle_name: pick('middle_name', defaults.middle_name || '', 80) || undefined,
    course: pick('course', defaults.course, 120),
    year: pick('year', defaults.year, 40),
    section: pick('section', defaults.section, 40),
    email: pick('email', defaults.email, 160),
    bio: pick('bio', defaults.bio || '', 600) || undefined,
    school: pick('school', defaults.school || '', 160) || undefined,
  };

  if (
    typeof raw.coverAccent === 'string' &&
    VALID_COVER_ACCENTS.has(raw.coverAccent as NonNullable<UserProfile['coverAccent']>)
  ) {
    user.coverAccent = raw.coverAccent as NonNullable<UserProfile['coverAccent']>;
  } else if (raw.coverAccent !== undefined) {
    repaired = true;
  }

  if (raw.avatar !== undefined && raw.avatar !== '') {
    if (isSafeAvatarUrl(raw.avatar)) {
      user.avatar = raw.avatar.trim();
    } else {
      repaired = true;
    }
  }

  return { user, repaired };
}

function sanitizeSubjects(raw: unknown): { subjects: Subject[]; repaired: boolean } {
  const source = Array.isArray(raw) ? raw : null;
  let repaired = source === null;
  const input = source ?? DEFAULT_WORKSPACE.subjects;

  const cleaned: Subject[] = [];
  for (const item of input) {
    if (!isPlainObject(item)) {
      repaired = true;
      continue;
    }
    const subjectName = cleanString(item.subject_name, '', 120).trim();
    if (!subjectName) {
      repaired = true;
      continue;
    }
    const subjectCode =
      cleanString(item.subject_code, '', 40).trim() || subjectName.slice(0, 16).toUpperCase();
    const id =
      typeof item.id === 'number' && Number.isFinite(item.id) && item.id > 0
        ? Math.floor(item.id)
        : 0;
    if (id !== item.id || subjectCode !== item.subject_code || subjectName !== item.subject_name) {
      repaired = true;
    }
    cleaned.push({
      id,
      subject_code: subjectCode,
      subject_name: subjectName,
      semester: cleanString(item.semester, '', 80).trim(),
      instructor: cleanString(item.instructor, '', 80).trim(),
    });
  }

  const normalized = ensureCoreSubjects(cleaned);
  if (
    normalized.length !== cleaned.length ||
    normalized.some((s, idx) => s.id !== cleaned[idx]?.id)
  ) {
    repaired = true;
  }

  return { subjects: normalized, repaired };
}

function sanitizeFiles(
  raw: unknown,
  deletedBuiltInIds: number[]
): { files: WorkspaceFile[]; repaired: boolean } {
  const source = Array.isArray(raw) ? raw : null;
  let repaired = source === null;
  const input = source ?? DEFAULT_WORKSPACE.files;

  let nextFallbackId =
    input.reduce((max, item) => {
      if (isPlainObject(item) && typeof item.id === 'number' && Number.isFinite(item.id)) {
        return Math.max(max, Math.floor(item.id));
      }
      return max;
    }, 10_000) + 1;

  const cleaned: WorkspaceFile[] = [];
  for (const item of input) {
    if (!isPlainObject(item)) {
      repaired = true;
      continue;
    }
    const fileName = cleanString(item.file_name, '', 180).trim();
    if (!fileName) {
      repaired = true;
      continue;
    }
    let id: number;
    if (typeof item.id === 'number' && Number.isFinite(item.id) && item.id > 0) {
      id = Math.floor(item.id);
    } else {
      id = nextFallbackId;
      nextFallbackId += 1;
      repaired = true;
    }

    const inferredType = fileType(fileName);
    const resolvedType: FileCategory =
      typeof item.file_type === 'string' &&
      VALID_FILE_CATEGORIES.has(item.file_type as FileCategory)
        ? (item.file_type as FileCategory)
        : inferredType;
    if (resolvedType !== item.file_type) repaired = true;

    let content = typeof item.content === 'string' ? item.content : '';
    if (typeof item.content !== 'string') repaired = true;

    if (
      resolvedType === 'pdf' &&
      content.trimStart().toLowerCase().startsWith('data:') &&
      !SAFE_PDF_DATA_URL_RE.test(content.trim())
    ) {
      content = '';
      repaired = true;
    }

    const rawSize = typeof item.file_size === 'number' ? item.file_size : Number(item.file_size);
    const fileSize =
      Number.isFinite(rawSize) && rawSize >= 0 ? Math.floor(rawSize) : content.length;
    if (fileSize !== item.file_size) repaired = true;

    const record: WorkspaceFile = {
      id,
      file_name: fileName,
      file_type: resolvedType,
      language:
        typeof item.language === 'string' && item.language.trim()
          ? cleanString(item.language, languageFor(fileName), 40).trim()
          : languageFor(fileName),
      subject: cleanString(item.subject, 'Personal workspace', 120).trim() || 'Personal workspace',
      file_size: fileSize,
      source_device: cleanString(item.source_device, 'Workspace Editor', 80).trim() || 'Workspace Editor',
      content,
    };

    if (typeof item.mime_type === 'string' && item.mime_type.trim()) {
      record.mime_type = cleanString(item.mime_type, '', 120).trim();
    }
    if (typeof item.created_at === 'string') record.created_at = item.created_at.slice(0, 64);
    if (typeof item.updated_at === 'string') record.updated_at = item.updated_at.slice(0, 64);
    if (typeof item.isBuiltIn === 'boolean') record.isBuiltIn = item.isBuiltIn;
    if (typeof item.isReadOnly === 'boolean') record.isReadOnly = item.isReadOnly;
    if (item.assetUrl !== undefined && item.assetUrl !== '') {
      if (isSafeAssetUrl(item.assetUrl)) {
        record.assetUrl = item.assetUrl.trim();
      } else {
        repaired = true;
      }
    }
    if (typeof item.isPortal === 'boolean') record.isPortal = item.isPortal;
    if (typeof item.portalTitle === 'string') record.portalTitle = item.portalTitle.slice(0, 160);
    if (typeof item.portalSubtitle === 'string') {
      record.portalSubtitle = item.portalSubtitle.slice(0, 200);
    }
    if (typeof item.portalDescription === 'string') {
      record.portalDescription = item.portalDescription.slice(0, 600);
    }
    if (typeof item.linkedCssName === 'string') {
      record.linkedCssName = item.linkedCssName.slice(0, 180);
    }

    cleaned.push(record);
  }

  const reconciled = reconcileBuiltInWorkspaceFiles(cleaned, deletedBuiltInIds);
  return { files: reconciled.files, repaired: repaired || reconciled.changed };
}

function sanitizeFolders(raw: unknown): { folders: CustomFolder[]; repaired: boolean } {
  if (!Array.isArray(raw)) return { folders: [], repaired: raw !== undefined };
  let repaired = false;
  const seenNames = new Set<string>();
  const usedIds = new Set<number>();
  let maxId = 0;
  const folders: CustomFolder[] = [];

  for (const item of raw) {
    if (!isPlainObject(item)) {
      repaired = true;
      continue;
    }
    const name = cleanString(item.name, '', 80).trim();
    const key = name.toLowerCase();
    if (!name || seenNames.has(key)) {
      repaired = true;
      continue;
    }
    seenNames.add(key);
    let id =
      typeof item.id === 'number' && Number.isFinite(item.id) && item.id > 0
        ? Math.floor(item.id)
        : 0;
    if (!id || usedIds.has(id)) {
      maxId += 1;
      while (usedIds.has(maxId)) maxId += 1;
      id = maxId;
      repaired = true;
    } else if (id > maxId) {
      maxId = id;
    }
    usedIds.add(id);
    if (name !== item.name) repaired = true;
    folders.push({ id, name });
  }

  return { folders, repaired };
}

function sanitizeActivity(raw: unknown): { activity: ActivityEntry[]; repaired: boolean } {
  if (!Array.isArray(raw)) return { activity: [], repaired: raw !== undefined };
  let repaired = false;
  const activity: ActivityEntry[] = [];
  for (const item of raw.slice(0, 30)) {
    if (!isPlainObject(item)) {
      repaired = true;
      continue;
    }
    activity.push({
      action_type: cleanString(item.action_type, 'updated', 32).trim() || 'updated',
      file_name: cleanString(item.file_name, 'file', 180).trim() || 'file',
      details: cleanString(item.details, '', 240).trim(),
      timestamp:
        typeof item.timestamp === 'string' && !Number.isNaN(Date.parse(item.timestamp))
          ? item.timestamp
          : new Date().toISOString(),
    });
  }
  if (raw.length > 30) repaired = true;
  return { activity, repaired };
}

function sanitizeDevices(raw: unknown): { devices: DeviceConnection[]; repaired: boolean } {
  if (!Array.isArray(raw)) return { devices: [], repaired: raw !== undefined };
  let repaired = false;
  const devices: DeviceConnection[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) {
      repaired = true;
      continue;
    }
    if (
      item.platform !== 'android' &&
      item.platform !== 'huawei' &&
      item.platform !== 'windows' &&
      item.platform !== 'macos'
    ) {
      repaired = true;
      continue;
    }
    devices.push({
      platform: item.platform,
      device_name: cleanString(item.device_name, 'Connected device', 100).trim() || 'Connected device',
      folder_path: cleanString(item.folder_path, '', 260).trim(),
      last_synced_at:
        typeof item.last_synced_at === 'string' ? item.last_synced_at.slice(0, 64) : new Date().toISOString(),
    });
  }
  return { devices, repaired };
}

export function sanitizeWorkspaceData(raw: unknown): {
  data: WorkspaceData;
  repaired: boolean;
} {
  if (!isPlainObject(raw)) {
    const fallbackFiles = reconcileBuiltInWorkspaceFiles(DEFAULT_WORKSPACE.files, []);
    return {
      data: {
        ...DEFAULT_WORKSPACE,
        subjects: ensureCoreSubjects(DEFAULT_WORKSPACE.subjects),
        files: fallbackFiles.files,
      },
      repaired: true,
    };
  }

  let repaired = false;

  const rawDeleted = Array.isArray(raw.deletedBuiltInIds) ? raw.deletedBuiltInIds : [];
  if (raw.deletedBuiltInIds !== undefined && !Array.isArray(raw.deletedBuiltInIds)) {
    repaired = true;
  }
  const deletedBuiltInIds = Array.from(
    new Set(
      rawDeleted
        .filter((id): id is number => typeof id === 'number' && Number.isFinite(id) && id > 0)
        .map((id) => Math.floor(id))
    )
  );
  if (deletedBuiltInIds.length !== rawDeleted.length) repaired = true;

  const userRes = sanitizeUser(raw.user);
  const subjectsRes = sanitizeSubjects(raw.subjects);
  const filesRes = sanitizeFiles(raw.files, deletedBuiltInIds);
  const foldersRes = sanitizeFolders(raw.folders);
  const activityRes = sanitizeActivity(raw.activity);
  const devicesRes = sanitizeDevices(raw.devices);

  const theme: 'light' | 'dark' = raw.theme === 'dark' ? 'dark' : 'light';
  if (raw.theme !== undefined && raw.theme !== 'light' && raw.theme !== 'dark') {
    repaired = true;
  }

  const seasonalTheme = isValidSeasonalTheme(raw.seasonalTheme) ? raw.seasonalTheme : 'classic';
  if (raw.seasonalTheme !== undefined && seasonalTheme !== raw.seasonalTheme) {
    repaired = true;
  }

  const background: '' | 'Subtle Dot Matrix' =
    raw.background === 'Subtle Dot Matrix' ? 'Subtle Dot Matrix' : '';
  if (raw.background !== undefined && raw.background !== '' && raw.background !== 'Subtle Dot Matrix') {
    repaired = true;
  }

  const rawFontSize = typeof raw.fontSize === 'number' ? raw.fontSize : Number(raw.fontSize);
  const fontSize =
    Number.isFinite(rawFontSize) ? Math.min(24, Math.max(11, Math.round(rawFontSize))) : 15;
  if (raw.fontSize !== undefined && fontSize !== raw.fontSize) {
    repaired = true;
  }

  return {
    data: {
      user: userRes.user,
      subjects: subjectsRes.subjects,
      files: filesRes.files,
      deletedBuiltInIds,
      folders: foldersRes.folders,
      activity: activityRes.activity,
      devices: devicesRes.devices,
      theme,
      seasonalTheme,
      background,
      fontSize,
    },
    repaired:
      repaired ||
      userRes.repaired ||
      subjectsRes.repaired ||
      filesRes.repaired ||
      foldersRes.repaired ||
      activityRes.repaired ||
      devicesRes.repaired,
  };
}
