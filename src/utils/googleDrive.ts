import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';

export const DRIVE_APP_FOLDER_NAME = 'Studyspace Backups';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  parents?: string[];
}

export class DriveAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'DriveAuthError';
    this.status = status;
  }
}

// In-memory access token cache ONLY (never persisted to localStorage or sessionStorage).
let cachedAccessToken: string | null = null;
let isSigningIn = false;

export function getCachedDriveToken(): string | null {
  return cachedAccessToken;
}

export function clearCachedDriveToken(): void {
  cachedAccessToken = null;
}

export function initDriveAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(user);
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.(null);
    }
  });
}

export async function signInForGoogleDrive(): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    // Prompt account/consent selection when re-authorizing Drive access.
    googleProvider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain a Google Drive access token. Please try signing in again.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function driveFetch(url: string, accessToken: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new DriveAuthError(
      'Your Google Drive session expired. Please sign in with Google again.',
      401
    );
  }
  if (!res.ok) {
    let detail = `Google Drive request failed (${res.status}).`;
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      if (errBody?.error?.message) detail = errBody.error.message;
    } catch {
      // Keep generic message
    }
    throw new DriveAuthError(detail, res.status);
  }
  return res;
}

export async function listDriveFiles(
  accessToken: string,
  options: { search?: string; onlyAppFolder?: boolean; pageSize?: number } = {}
): Promise<DriveFileItem[]> {
  const parts: string[] = ['trashed = false', "mimeType != 'application/vnd.google-apps.folder'"];

  if (options.onlyAppFolder) {
    const folderId = await findAppFolderId(accessToken);
    if (!folderId) return [];
    parts.push(`'${escapeDriveQueryValue(folderId)}' in parents`);
  }

  const trimmed = (options.search || '').trim();
  if (trimmed) {
    parts.push(`name contains '${escapeDriveQueryValue(trimmed)}'`);
  }

  const params = new URLSearchParams({
    q: parts.join(' and '),
    pageSize: String(Math.min(Math.max(options.pageSize || 40, 1), 100)),
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,size,modifiedTime,webViewLink,parents)',
  });

  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return Array.isArray(data.files) ? data.files : [];
}

export async function findAppFolderId(
  accessToken: string,
  folderName = DRIVE_APP_FOLDER_NAME
): Promise<string | null> {
  const q = [
    'trashed = false',
    "mimeType = 'application/vnd.google-apps.folder'",
    `name = '${escapeDriveQueryValue(folderName)}'`,
  ].join(' and ');
  const params = new URLSearchParams({ q, pageSize: '1', fields: 'files(id,name)' });
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  const data = (await res.json()) as { files?: { id: string }[] };
  return data.files?.[0]?.id || null;
}

export async function getOrCreateAppFolderId(
  accessToken: string,
  folderName = DRIVE_APP_FOLDER_NAME
): Promise<string> {
  const existing = await findAppFolderId(accessToken, folderName);
  if (existing) return existing;

  const res = await driveFetch('https://www.googleapis.com/drive/v3/files', accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  const data = (await res.json()) as { id?: string };
  if (!data.id) {
    throw new Error('Could not create the Studyspace Backups folder in Google Drive.');
  }
  return data.id;
}

export async function findExistingDriveFileByName(
  accessToken: string,
  name: string,
  folderId?: string | null
): Promise<DriveFileItem | null> {
  const parts = [
    'trashed = false',
    "mimeType != 'application/vnd.google-apps.folder'",
    `name = '${escapeDriveQueryValue(name)}'`,
  ];
  if (folderId) {
    parts.push(`'${escapeDriveQueryValue(folderId)}' in parents`);
  }
  const params = new URLSearchParams({
    q: parts.join(' and '),
    pageSize: '1',
    fields: 'files(id,name,mimeType,size,modifiedTime,webViewLink,parents)',
  });
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return data.files?.[0] || null;
}

export async function uploadBlobToDrive(
  accessToken: string,
  params: {
    name: string;
    blob: Blob;
    mimeType?: string;
    folderId?: string | null;
    overwriteFileId?: string | null;
  }
): Promise<DriveFileItem> {
  const mimeType = params.mimeType || params.blob.type || 'application/octet-stream';
  const metadata: Record<string, unknown> = { name: params.name, mimeType };
  if (!params.overwriteFileId && params.folderId) {
    metadata.parents = [params.folderId];
  }

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json; charset=UTF-8' })
  );
  form.append('file', params.blob, params.name);

  const url = params.overwriteFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
        params.overwriteFileId
      )}?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink';

  const res = await driveFetch(url, accessToken, {
    method: params.overwriteFileId ? 'PATCH' : 'POST',
    body: form,
  });
  return (await res.json()) as DriveFileItem;
}

const GOOGLE_EXPORT_MAP: Record<string, { exportMime: string; ext: string }> = {
  'application/vnd.google-apps.document': { exportMime: 'text/plain', ext: '.txt' },
  'application/vnd.google-apps.spreadsheet': { exportMime: 'text/csv', ext: '.csv' },
  'application/vnd.google-apps.presentation': { exportMime: 'application/pdf', ext: '.pdf' },
};

export async function downloadDriveFileAsBrowserFile(
  accessToken: string,
  item: DriveFileItem
): Promise<File> {
  const exportSpec = GOOGLE_EXPORT_MAP[item.mimeType];
  const url = exportSpec
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        item.id
      )}/export?mimeType=${encodeURIComponent(exportSpec.exportMime)}`
    : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.id)}?alt=media`;

  const res = await driveFetch(url, accessToken);
  const blob = await res.blob();
  const safeName =
    exportSpec && !item.name.toLowerCase().endsWith(exportSpec.ext)
      ? `${item.name}${exportSpec.ext}`
      : item.name;
  const mime = exportSpec?.exportMime || item.mimeType || blob.type || 'application/octet-stream';
  return new File([blob], safeName, { type: mime });
}

export function dataUrlOrTextToBlob(content: string, fallbackMime = 'text/plain'): Blob {
  if (content.startsWith('data:')) {
    const commaIdx = content.indexOf(',');
    if (commaIdx > 0) {
      const header = content.slice(5, commaIdx);
      const mime = header.split(';')[0] || fallbackMime;
      const isBase64 = header.includes(';base64');
      const raw = content.slice(commaIdx + 1);
      if (isBase64) {
        const binary = atob(raw);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }
        return new Blob([bytes], { type: mime });
      }
      return new Blob([decodeURIComponent(raw)], { type: mime });
    }
  }
  return new Blob([content], { type: `${fallbackMime}; charset=utf-8` });
}
