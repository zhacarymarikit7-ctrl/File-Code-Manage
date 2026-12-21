import type { LocalAccountRecord, Subject, WorkspaceData, WorkspaceFile } from '../types/workspace';
import { ensureCoreSubjects, IT111_BUILT_IN_FILES, reconcileBuiltInFiles } from './it111Portals';
import { IT112_LOCKED_BUILT_IN_FILES } from './it112Activities';
import { isValidSeasonalTheme } from './seasonalThemes';

export { ensureCoreSubjects };

const DB_NAME = 'campusos-workspace';
const DB_VERSION = 1;

const STARTER_SAMPLE_FILES: WorkspaceFile[] = [
  {
    id: 1,
    file_name: 'binary-search.py',
    file_type: 'code',
    language: 'python',
    subject: 'Data Structures',
    file_size: 2840,
    source_device: 'Workspace Editor',
    updated_at: new Date().toISOString(),
    content:
      'def binary_search(values, target):\n    low, high = 0, len(values) - 1\n\n    while low <= high:\n        mid = (low + high) // 2\n        if values[mid] == target:\n            return mid\n        if values[mid] < target:\n            low = mid + 1\n        else:\n            high = mid - 1\n\n    return -1\n\n# Example: values must be sorted\nprint(binary_search([2, 5, 8, 12, 16], 12))',
  },
  {
    id: 2,
    file_name: 'portfolio.html',
    file_type: 'web',
    language: 'html',
    subject: 'Web Development',
    file_size: 4820,
    source_device: 'Workspace Editor',
    updated_at: new Date(Date.now() - 86400000).toISOString(),
    content:
      '<!doctype html>\n<html>\n<head><title>My portfolio</title></head>\n<body>\n  <main>\n    <h1>Hello, world.</h1>\n    <p>Building thoughtful things, one line at a time.</p>\n  </main>\n</body>\n</html>',
  },
  {
    id: 3,
    file_name: 'lecture-notes.pdf',
    file_type: 'pdf',
    language: 'plaintext',
    subject: 'Database Systems',
    file_size: 145220,
    source_device: 'Android Campus Tablet',
    updated_at: new Date(Date.now() - 172800000).toISOString(),
    content: 'PDF preview is available for stored documents.',
  },
  {
    id: 4,
    file_name: 'week-04-notes.docx',
    file_type: 'docx',
    language: 'plaintext',
    subject: 'Data Structures',
    file_size: 22840,
    source_device: 'Workspace Editor',
    updated_at: new Date(Date.now() - 259200000).toISOString(),
    content:
      'Week 04 — Trees and Traversal\n\nA tree is a hierarchical data structure made up of nodes.\n\nKey ideas\n• Root: the topmost node\n• Leaf: a node with no children\n• Traversal: a systematic way to visit each node',
  },
  {
    id: 5,
    file_name: 'hello-gdb.c',
    file_type: 'code',
    language: 'c',
    subject: 'Data Structures',
    file_size: 265,
    source_device: 'Workspace Editor',
    updated_at: new Date().toISOString(),
    content:
      '#include <stdio.h>\n\nint sum_to(int n) {\n    int total = 0;\n    for (int i = 1; i <= n; i++) {\n        total += i;\n    }\n    return total;\n}\n\nint main(void) {\n    int n = 5;\n    printf("Sum 1..%d = %d\\n", n, sum_to(n));\n    return 0;\n}',
  },
];

export const IT112_BUILT_IN_FILES: WorkspaceFile[] = [
  { id: 101, file_name: 'it112-syllabus.md', file_type: 'code', language: 'markdown', subject: 'IT112', file_size: 1200, source_device: 'Built-in System', content: '# IT112 — Advanced Networking & Systems\n\nCourse overview, laboratory exercises, and networking protocols.' },
  { id: 102, file_name: 'networking-basics.py', file_type: 'code', language: 'python', subject: 'IT112', file_size: 850, source_device: 'Built-in System', content: 'import socket\n\nprint("IT112: Network socket initialization successful.")\nhost = socket.gethostname()\nprint(f"Hostname: {host}")' },
  { id: 103, file_name: 'tcp-udp-demo.py', file_type: 'code', language: 'python', subject: 'IT112', file_size: 920, source_device: 'Built-in System', content: '# TCP vs UDP Simulation\nprint("TCP: Reliable, connection-oriented socket stream.")\nprint("UDP: Fast, connectionless datagram transmission.")' },
  { id: 104, file_name: 'subnet-calculator.py', file_type: 'code', language: 'python', subject: 'IT112', file_size: 780, source_device: 'Built-in System', content: 'def calc_subnet(cidr):\n    print(f"Calculating subnet mask for /{cidr}")\ncalc_subnet(24)' },
  { id: 105, file_name: 'dns-lookup.py', file_type: 'code', language: 'python', subject: 'IT112', file_size: 640, source_device: 'Built-in System', content: 'import socket\n\ntarget = "localhost"\nip = socket.gethostbyname(target)\nprint(f"{target} resolves to {ip}")' },
  { id: 106, file_name: 'http-server-mock.py', file_type: 'code', language: 'python', subject: 'IT112', file_size: 810, source_device: 'Built-in System', content: 'print("HTTP Mock Server running on port 8080...")\nprint("Status: 200 OK")' },
  { id: 107, file_name: 'packet-analyzer.py', file_type: 'code', language: 'python', subject: 'IT112', file_size: 940, source_device: 'Built-in System', content: 'header = {"src_ip": "192.168.1.10", "dst_ip": "10.0.0.1", "port": 443}\nprint("Packet Header:", header)' },
  { id: 108, file_name: 'routing-table.py', file_type: 'code', language: 'python', subject: 'IT112', file_size: 890, source_device: 'Built-in System', content: 'routes = [("0.0.0.0/0", "192.168.1.1"), ("10.0.0.0/8", "10.0.0.1")]; print("Routing table loaded:", len(routes), "entries")' },
  { id: 109, file_name: 'firewall-rules.py', file_type: 'code', language: 'python', subject: 'IT112', file_size: 760, source_device: 'Built-in System', content: 'rules = ["ALLOW tcp from any to port 80", "BLOCK all from untrusted"]\nprint("Firewall active:", rules)' },
  { id: 110, file_name: 'bandwidth-test.py', file_type: 'code', language: 'python', subject: 'IT112', file_size: 620, source_device: 'Built-in System', content: 'mbps = 100.0\nlatency_ms = 4.2\nprint(f"Bandwidth: {mbps} Mbps | Latency: {latency_ms} ms")' },
  { id: 111, file_name: 'ipv4-validator.py', file_type: 'code', language: 'python', subject: 'IT112', file_size: 830, source_device: 'Built-in System', content: 'import re\n\ndef is_valid_ip(ip):\n    return bool(re.match(r"^\\d{1,3}(\\.\\d{1,3}){3}$", ip))\nprint("192.168.1.1 valid?", is_valid_ip("192.168.1.1"))' },
  { id: 112, file_name: 'ethernet-frame.c', file_type: 'code', language: 'c', subject: 'IT112', file_size: 510, source_device: 'Built-in System', content: '#include <stdio.h>\nint main(void) {\n    printf("Ethernet Frame Parser (IT112)\\n");\n    return 0;\n}' },
  { id: 113, file_name: 'arp-cache.c', file_type: 'code', language: 'c', subject: 'IT112', file_size: 480, source_device: 'Built-in System', content: '#include <stdio.h>\nint main(void) {\n    printf("ARP Cache Table Initialized\\n");\n    return 0;\n}' },
  { id: 114, file_name: 'checksum-calc.c', file_type: 'code', language: 'c', subject: 'IT112', file_size: 530, source_device: 'Built-in System', content: '#include <stdio.h>\nint main(void) {\n    printf("IP Header Checksum OK\\n");\n    return 0;\n}' },
  { id: 115, file_name: 'ping-utility.c', file_type: 'code', language: 'c', subject: 'IT112', file_size: 560, source_device: 'Built-in System', content: '#include <stdio.h>\nint main(void) {\n    printf("PING 8.8.8.8 56 bytes of data\\n64 bytes: icmp_seq=1 ttl=118 time=12.4 ms\\n");\n    return 0;\n}' },
  { id: 116, file_name: 'network-schema.html', file_type: 'web', language: 'html', subject: 'IT112', file_size: 720, source_device: 'Built-in System', content: '<div style="font-family:sans-serif;padding:20px;"><h2>IT112 Network Topology</h2><p>Router -> Switch -> Subnet Workstations</p></div>' },
  { id: 117, file_name: 'protocol-stack.html', file_type: 'web', language: 'html', subject: 'IT112', file_size: 690, source_device: 'Built-in System', content: '<div style="font-family:sans-serif;padding:20px;"><h2>OSI Model</h2><ol><li>Application</li><li>Transport</li><li>Network</li><li>Data Link</li></ol></div>' },
  { id: 118, file_name: 'wireless-security.md', file_type: 'code', language: 'markdown', subject: 'IT112', file_size: 820, source_device: 'Built-in System', content: '# Wireless Security\n\nComparison of WPA2, WPA3-Enterprise, and SAE handshake protocols.' },
  { id: 119, file_name: 'cloud-networking.md', file_type: 'code', language: 'markdown', subject: 'IT112', file_size: 890, source_device: 'Built-in System', content: '# Cloud Networking\n\nVirtual Private Clouds (VPC), Internet Gateways, and Security Groups.' },
  { id: 120, file_name: 'it112-final-review.sql', file_type: 'code', language: 'sql', subject: 'IT112', file_size: 650, source_device: 'Built-in System', content: 'CREATE TABLE it112_students (id INT PRIMARY KEY, name TEXT, grade REAL);\nINSERT INTO it112_students VALUES (1, "Student A", 95.5);\nSELECT * FROM it112_students;' },
];

export const REMOVABLE_BUILT_IN_IDS = new Set<number>(IT112_BUILT_IN_FILES.map((f) => f.id));

export const SAMPLE_FILES: WorkspaceFile[] = [
  ...STARTER_SAMPLE_FILES,
  ...IT112_BUILT_IN_FILES,
  ...IT112_LOCKED_BUILT_IN_FILES,
  ...IT111_BUILT_IN_FILES,
];

export function reconcileBuiltInWorkspaceFiles(
  rawFiles: WorkspaceFile[],
  deletedBuiltInIds: number[] = []
): {
  files: WorkspaceFile[];
  changed: boolean;
} {
  return reconcileBuiltInFiles(
    rawFiles,
    IT112_BUILT_IN_FILES,
    deletedBuiltInIds,
    IT112_LOCKED_BUILT_IN_FILES
  );
}

export const DEFAULT_SUBJECTS: Subject[] = [
  {
    id: 1,
    subject_code: 'IT 111',
    subject_name: 'IT111',
    semester: '1st Semester 2026-2027',
    instructor: 'Department Faculty',
  },
  {
    id: 2,
    subject_code: 'IT 112',
    subject_name: 'IT112',
    semester: '1st Semester 2026-2027',
    instructor: 'Department Faculty',
  },
  {
    id: 3,
    subject_code: 'CS 201',
    subject_name: 'Data Structures',
    semester: '1st Semester 2026-2027',
    instructor: 'Prof. Rivera',
  },
  {
    id: 4,
    subject_code: 'IT 204',
    subject_name: 'Web Development',
    semester: '1st Semester 2026-2027',
    instructor: 'Faculty Staff',
  },
  {
    id: 5,
    subject_code: 'CS 210',
    subject_name: 'Database Systems',
    semester: '1st Semester 2026-2027',
    instructor: 'Prof. Santos',
  },
];

export const DEFAULT_WORKSPACE: WorkspaceData = {
  subjects: DEFAULT_SUBJECTS,
  files: SAMPLE_FILES,
  deletedBuiltInIds: [],
  activity: [],
  user: {
    first_name: 'Alex',
    last_name: 'Morgan',
    course: 'BS Computer Science',
    year: '2nd Year',
    section: 'B',
    email: 'alex.morgan@campus.edu',
    bio: 'Computer science student building coursework and C/Python projects.',
    school: 'Campus Institute of Technology',
    coverAccent: 'blue',
  },
  devices: [],
  folders: [],
  theme: 'light',
  seasonalTheme: 'classic',
  background: '',
  fontSize: 15,
};

function parseLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function openWorkspaceDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB is unavailable in this browser'));
      return;
    }
    let settled = false;
    const finish = (cb: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cb();
    };
    const timer = window.setTimeout(() => {
      finish(() => reject(new Error('Local database timed out; using browser fallback storage')));
    }, 4000);
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('workspace')) {
        db.createObjectStore('workspace', { keyPath: 'key' });
      }
    };
    request.onsuccess = () => {
      if (settled) {
        request.result.close();
        return;
      }
      finish(() => resolve(request.result));
    };
    request.onerror = () =>
      finish(() => reject(request.error || new Error('Could not open local workspace database')));
    request.onblocked = () =>
      finish(() => reject(new Error('Local database is busy in another tab')));
  });
}

export function readWorkspaceFromDb(db: IDBDatabase): Promise<Partial<WorkspaceData> | null> {
  return new Promise((resolve, reject) => {
    const request = db.transaction('workspace', 'readonly').objectStore('workspace').get('main');
    request.onsuccess = () => resolve((request.result?.data as Partial<WorkspaceData>) || null);
    request.onerror = () => reject(request.error);
  });
}

export function writeWorkspaceToDb(db: IDBDatabase, data: WorkspaceData): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('workspace', 'readwrite');
    tx.objectStore('workspace').put({ key: 'main', data, savedAt: new Date().toISOString() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Workspace save failed'));
    tx.onabort = () => reject(tx.error || new Error('Workspace save was interrupted'));
  });
}

export function deleteWorkspaceFromDb(db: IDBDatabase): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('workspace', 'readwrite');
      tx.objectStore('workspace').delete('main');
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function loadLegacyWorkspace(): WorkspaceData {
  return {
    subjects: parseLocal('campus_subjects', DEFAULT_SUBJECTS),
    files: parseLocal('campus_files', SAMPLE_FILES),
    deletedBuiltInIds: parseLocal<number[]>('campus_deleted_builtins', []),
    activity: parseLocal('campus_activity', []),
    user: parseLocal('campus_profile', DEFAULT_WORKSPACE.user),
    devices: parseLocal('campus_devices', []),
    folders: parseLocal('campus_folders', []),
    theme: parseLocal<string>('campus_theme', 'light') === 'dark' ? 'dark' : 'light',
    seasonalTheme: (() => {
      const saved = parseLocal<string>('campus_seasonal_theme', 'classic');
      return isValidSeasonalTheme(saved) ? saved : 'classic';
    })(),
    background:
      parseLocal<string>('campus_background', '') === 'Subtle Dot Matrix'
        ? 'Subtle Dot Matrix'
        : '',
    fontSize: Number(parseLocal('campus_font_size', 15)) || 15,
  };
}

export function persistToLocalStorage(data: WorkspaceData): void {
  try {
    localStorage.setItem(
      'campus_files',
      JSON.stringify(data.files.filter((f) => !f.content?.startsWith('data:')))
    );
    localStorage.setItem(
      'campus_deleted_builtins',
      JSON.stringify(data.deletedBuiltInIds || [])
    );
    localStorage.setItem('campus_subjects', JSON.stringify(data.subjects));
    localStorage.setItem('campus_activity', JSON.stringify(data.activity));
    localStorage.setItem('campus_profile', JSON.stringify(data.user));
    localStorage.setItem('campus_devices', JSON.stringify(data.devices));
    localStorage.setItem('campus_folders', JSON.stringify(data.folders));
    localStorage.setItem('campus_theme', JSON.stringify(data.theme));
    localStorage.setItem('campus_seasonal_theme', JSON.stringify(data.seasonalTheme || 'classic'));
    localStorage.setItem('campus_background', JSON.stringify(data.background));
    localStorage.setItem('campus_font_size', JSON.stringify(data.fontSize));
  } catch {
    // Ignore localStorage quota failures; IndexedDB stores full binary payloads.
  }
}

export function clearLocalWorkspaceKeys(): void {
  [
    'campus_profile',
    'campus_subjects',
    'campus_files',
    'campus_deleted_builtins',
    'campus_activity',
    'campus_devices',
    'campus_folders',
    'campus_theme',
    'campus_seasonal_theme',
    'campus_accent',
    'campus_background',
    'campus_font_size',
  ].forEach((k) => localStorage.removeItem(k));
}

export async function passwordDigest(password: string, salt: string): Promise<string> {
  if (!crypto.subtle) {
    throw new Error('Secure password storage requires a secure browser connection (HTTPS).');
  }
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: Uint8Array.from(atob(salt), (c) => c.charCodeAt(0)),
      iterations: 120000,
      hash: 'SHA-256',
    },
    key,
    256
  );
  return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getLocalAccount(): LocalAccountRecord | null {
  return parseLocal<LocalAccountRecord | null>('fcm_local_account', null);
}
