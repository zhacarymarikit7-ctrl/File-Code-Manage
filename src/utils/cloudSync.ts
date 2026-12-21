import {
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  CustomFolder,
  Subject,
  UserProfile,
  WorkspaceData,
  WorkspaceFile,
} from '../types/workspace';
import { sanitizeLogId, type SecurityCategory, type SecurityEvent, type SecuritySeverity } from './securitySensor';

export const MAX_CLOUD_CONTENT_LEN = 600000;

function toIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

export async function signInWithGoogleCloud(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutGoogleCloud(): Promise<void> {
  await signOut(auth);
}

export function splitDisplayName(user: User): { first_name: string; last_name: string } {
  const raw = (user.displayName || '').trim();
  if (!raw) {
    const emailPrefix = (user.email || 'Student').split('@')[0];
    return { first_name: emailPrefix.slice(0, 80) || 'Student', last_name: '' };
  }
  const parts = raw.split(/\s+/);
  const first_name = parts[0].slice(0, 80) || 'Student';
  const last_name = parts.slice(1).join(' ').slice(0, 80);
  return { first_name, last_name };
}

export async function loadOrSeedCloudWorkspace(
  fbUser: User,
  localFallback: WorkspaceData
): Promise<Partial<WorkspaceData>> {
  const uid = fbUser.uid;
  const userPath = `users/${uid}`;
  let userSnap;
  try {
    userSnap = await getDoc(doc(db, 'users', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  if (!userSnap.exists()) {
    const names = splitDisplayName(fbUser);
    const seedProfile: UserProfile = {
      ...localFallback.user,
      first_name: names.first_name || localFallback.user.first_name || 'Student',
      last_name: names.last_name || localFallback.user.last_name || '',
      email: (fbUser.email || localFallback.user.email || '').slice(0, 160),
    };

    try {
      await setDoc(doc(db, 'users', uid), {
        ownerId: uid,
        first_name: seedProfile.first_name,
        middle_name: (seedProfile.middle_name || '').slice(0, 80),
        last_name: seedProfile.last_name,
        course: (seedProfile.course || '').slice(0, 120),
        year: (seedProfile.year || '').slice(0, 40),
        section: (seedProfile.section || '').slice(0, 40),
        email: seedProfile.email,
        bio: (seedProfile.bio || '').slice(0, 500),
        school: (seedProfile.school || '').slice(0, 160),
        coverAccent: seedProfile.coverAccent || 'blue',
        theme: localFallback.theme,
        background: localFallback.background,
        fontSize: localFallback.fontSize || 15,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }

    // Seed initial subjects, folders, and compact files (<= 10 docs for quota efficiency)
    const batch = writeBatch(db);
    localFallback.subjects.slice(0, 10).forEach((s) => {
      const sid = String(s.id);
      batch.set(doc(db, 'users', uid, 'subjects', sid), {
        ownerId: uid,
        subjectId: sid,
        subject_code: s.subject_code.slice(0, 40),
        subject_name: s.subject_name.slice(0, 120),
        semester: (s.semester || '').slice(0, 80),
        instructor: (s.instructor || '').slice(0, 80),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    localFallback.folders.slice(0, 10).forEach((folder) => {
      const fid = String(folder.id);
      batch.set(doc(db, 'users', uid, 'folders', fid), {
        ownerId: uid,
        folderId: fid,
        name: folder.name.slice(0, 80),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    localFallback.files.slice(0, 10).forEach((f) => {
      if ((f.content || '').length > MAX_CLOUD_CONTENT_LEN) return;
      const fid = String(f.id);
      batch.set(doc(db, 'users', uid, 'files', fid), {
        ownerId: uid,
        fileId: fid,
        file_name: f.file_name.slice(0, 180),
        file_type: f.file_type,
        language: (f.language || 'plaintext').slice(0, 40),
        subject: (f.subject || 'Personal workspace').slice(0, 120),
        file_size: Number(f.file_size) || 0,
        mime_type: (f.mime_type || 'text/plain').slice(0, 120),
        source_device: (f.source_device || 'Workspace Editor').slice(0, 80),
        content: f.content || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${userPath}/seed`);
    }

    return {
      user: {
        ...seedProfile,
        avatar: fbUser.photoURL || seedProfile.avatar,
      },
      subjects: localFallback.subjects,
      folders: localFallback.folders,
      files: localFallback.files,
      theme: localFallback.theme,
      background: localFallback.background,
      fontSize: localFallback.fontSize,
    };
  }

  const uData = userSnap.data();
  const filesPath = `users/${uid}/files`;
  const subjectsPath = `users/${uid}/subjects`;
  const foldersPath = `users/${uid}/folders`;

  let fileSnaps;
  let subjectSnaps;
  let folderSnaps;
  try {
    [fileSnaps, subjectSnaps, folderSnaps] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'files'), where('ownerId', '==', uid), limit(150))),
      getDocs(query(collection(db, 'users', uid, 'subjects'), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'users', uid, 'folders'), where('ownerId', '==', uid), limit(50))),
    ]);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, filesPath);
  }

  const cloudFiles: WorkspaceFile[] = fileSnaps.docs.map((d) => {
    const v = d.data();
    return {
      id: Number(v.fileId) || Number(d.id) || Date.now(),
      file_name: String(v.file_name || 'untitled.txt'),
      file_type: (v.file_type || 'file') as WorkspaceFile['file_type'],
      language: String(v.language || 'plaintext'),
      subject: String(v.subject || 'Personal workspace'),
      file_size: Number(v.file_size) || 0,
      mime_type: typeof v.mime_type === 'string' ? v.mime_type : undefined,
      source_device: String(v.source_device || 'Cloud Workspace'),
      content: String(v.content || ''),
      created_at: toIso(v.createdAt),
      updated_at: toIso(v.updatedAt),
    };
  });

  // Preserve any local-only oversized binary files that couldn't fit in Firestore (< 1MB doc limit)
  const cloudFileIds = new Set(cloudFiles.map((f) => f.id));
  const localOnlyLargeFiles = localFallback.files.filter(
    (f) => !cloudFileIds.has(f.id) && (f.content || '').length > MAX_CLOUD_CONTENT_LEN
  );

  const cloudSubjects: Subject[] = subjectSnaps.docs.map((d) => {
    const v = d.data();
    return {
      id: Number(v.subjectId) || Number(d.id) || Date.now(),
      subject_code: String(v.subject_code || ''),
      subject_name: String(v.subject_name || ''),
      semester: String(v.semester || ''),
      instructor: String(v.instructor || ''),
    };
  });

  const cloudFolders: CustomFolder[] = folderSnaps.docs.map((d) => {
    const v = d.data();
    return {
      id: Number(v.folderId) || Number(d.id) || Date.now(),
      name: String(v.name || 'Folder'),
    };
  });

  return {
    user: {
      first_name: String(uData.first_name || 'Student'),
      middle_name: String(uData.middle_name || ''),
      last_name: String(uData.last_name || ''),
      course: String(uData.course || ''),
      year: String(uData.year || ''),
      section: String(uData.section || ''),
      email: String(uData.email || fbUser.email || ''),
      bio: String(uData.bio || ''),
      school: String(uData.school || ''),
      coverAccent: (uData.coverAccent || 'blue') as UserProfile['coverAccent'],
      avatar: localFallback.user.avatar || fbUser.photoURL || undefined,
    },
    files: [...cloudFiles, ...localOnlyLargeFiles],
    subjects: cloudSubjects,
    folders: cloudFolders,
    theme: uData.theme === 'dark' ? 'dark' : 'light',
    background: uData.background === 'Subtle Dot Matrix' ? 'Subtle Dot Matrix' : '',
    fontSize: Number(uData.fontSize) || 15,
  };
}

export async function syncUserProfileToCloud(
  uid: string,
  profile: UserProfile,
  prefs: { theme: 'light' | 'dark'; background: '' | 'Subtle Dot Matrix'; fontSize: number }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      middle_name: (profile.middle_name || '').slice(0, 80),
      course: (profile.course || '').slice(0, 120),
      year: (profile.year || '').slice(0, 40),
      section: (profile.section || '').slice(0, 40),
      email: (profile.email || '').slice(0, 160),
      bio: (profile.bio || '').slice(0, 500),
      school: (profile.school || '').slice(0, 160),
      coverAccent: profile.coverAccent || 'blue',
      theme: prefs.theme,
      background: prefs.background,
      fontSize: Math.min(24, Math.max(11, prefs.fontSize || 15)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncFileToCloud(uid: string, file: WorkspaceFile): Promise<boolean> {
  if ((file.content || '').length > MAX_CLOUD_CONTENT_LEN) {
    return false;
  }
  const fid = String(file.id);
  const path = `users/${uid}/files/${fid}`;
  const ref = doc(db, 'users', uid, 'files', fid);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        file_name: file.file_name.slice(0, 180),
        file_type: file.file_type,
        language: (file.language || 'plaintext').slice(0, 40),
        subject: (file.subject || 'Personal workspace').slice(0, 120),
        file_size: Number(file.file_size) || 0,
        mime_type: (file.mime_type || 'text/plain').slice(0, 120),
        content: file.content || '',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        fileId: fid,
        file_name: file.file_name.slice(0, 180),
        file_type: file.file_type,
        language: (file.language || 'plaintext').slice(0, 40),
        subject: (file.subject || 'Personal workspace').slice(0, 120),
        file_size: Number(file.file_size) || 0,
        mime_type: (file.mime_type || 'text/plain').slice(0, 120),
        source_device: (file.source_device || 'Workspace Editor').slice(0, 80),
        content: file.content || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteFileFromCloud(uid: string, fileId: number): Promise<void> {
  const fid = String(fileId);
  const path = `users/${uid}/files/${fid}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'files', fid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncSubjectToCloud(uid: string, subject: Subject): Promise<void> {
  const sid = String(subject.id);
  const path = `users/${uid}/subjects/${sid}`;
  const ref = doc(db, 'users', uid, 'subjects', sid);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        subject_code: subject.subject_code.slice(0, 40),
        subject_name: subject.subject_name.slice(0, 120),
        semester: (subject.semester || '').slice(0, 80),
        instructor: (subject.instructor || '').slice(0, 80),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        subjectId: sid,
        subject_code: subject.subject_code.slice(0, 40),
        subject_name: subject.subject_name.slice(0, 120),
        semester: (subject.semester || '').slice(0, 80),
        instructor: (subject.instructor || '').slice(0, 80),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteSubjectFromCloud(uid: string, subjectId: number): Promise<void> {
  const sid = String(subjectId);
  const path = `users/${uid}/subjects/${sid}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'subjects', sid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncFolderToCloud(uid: string, folder: CustomFolder): Promise<void> {
  const fid = String(folder.id);
  const path = `users/${uid}/folders/${fid}`;
  const ref = doc(db, 'users', uid, 'folders', fid);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        name: folder.name.slice(0, 80),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        folderId: fid,
        name: folder.name.slice(0, 80),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteFolderFromCloud(uid: string, folderId: number): Promise<void> {
  const fid = String(folderId);
  const path = `users/${uid}/folders/${fid}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'folders', fid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncSecurityLogToCloud(uid: string, event: SecurityEvent): Promise<boolean> {
  const logId = sanitizeLogId(event.id);
  const path = `users/${uid}/securityLogs/${logId}`;
  const ref = doc(db, 'users', uid, 'securityLogs', logId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      return true;
    }
    await setDoc(ref, {
      ownerId: uid,
      logId,
      source: event.source === 'client' ? 'client' : 'server',
      severity: (['low', 'medium', 'high', 'critical'].includes(event.severity)
        ? event.severity
        : 'medium') as SecuritySeverity,
      category: ([
        'probe',
        'traversal',
        'sqli',
        'xss',
        'cmd_inject',
        'scanner_agent',
        'origin_spoof',
        'rate_limit',
        'auth_fail',
        'ws_violation',
        'malformed_probe',
        'brute_force',
        'locked_file',
        'tamper',
      ].includes(event.category)
        ? event.category
        : 'tamper') as SecurityCategory,
      title: (event.title || 'Security event').slice(0, 120),
      detail: (event.detail || '').slice(0, 300),
      path: (event.path || '/').slice(0, 160),
      method: (event.method || 'GET').slice(0, 16),
      maskedIp: (event.maskedIp || 'unknown').slice(0, 64),
      fingerprint: (event.fingerprint || 'unknown').slice(0, 64),
      userAgent: (event.userAgent || 'Unknown client').slice(0, 120),
      riskScore: Math.min(100, Math.max(0, Number(event.riskScore) || 0)),
      repeatCount: Math.min(100000, Math.max(1, Math.round(Number(event.repeatCount) || 1))),
      blocked: Boolean(event.blocked),
      detectedAt: (event.timestamp || new Date().toISOString()).slice(0, 40),
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}

export async function loadSecurityLogsFromCloud(uid: string): Promise<SecurityEvent[]> {
  const path = `users/${uid}/securityLogs`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', uid, 'securityLogs'),
        where('ownerId', '==', uid),
        limit(50)
      )
    );
    return snap.docs
      .map((d) => {
        const v = d.data();
        return {
          id: String(v.logId || d.id),
          source: v.source === 'client' ? 'client' : 'server',
          severity: (['low', 'medium', 'high', 'critical'].includes(String(v.severity))
            ? v.severity
            : 'medium') as SecuritySeverity,
          category: String(v.category || 'tamper') as SecurityCategory,
          title: String(v.title || 'Security event'),
          detail: String(v.detail || ''),
          path: String(v.path || '/'),
          method: String(v.method || 'GET'),
          maskedIp: String(v.maskedIp || 'unknown'),
          fingerprint: String(v.fingerprint || 'unknown'),
          userAgent: String(v.userAgent || 'Unknown client'),
          riskScore: Number(v.riskScore) || 0,
          repeatCount: Number(v.repeatCount) || 1,
          blocked: Boolean(v.blocked),
          timestamp: typeof v.detectedAt === 'string' && v.detectedAt ? v.detectedAt : toIso(v.createdAt),
          cloudSynced: true,
        } satisfies SecurityEvent;
      })
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
}

export async function clearSecurityLogsInCloud(uid: string): Promise<void> {
  const path = `users/${uid}/securityLogs`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', uid, 'securityLogs'),
        where('ownerId', '==', uid),
        limit(50)
      )
    );
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
