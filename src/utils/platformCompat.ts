export type PlatformId = 'android' | 'huawei' | 'windows' | 'macos';

export interface DevicePresetInfo {
  id: PlatformId;
  title: string;
  subtitle: string;
  defaultDeviceName: string;
  defaultFolderPath: string;
  badge: string;
}

export const DEVICE_PRESETS: Record<PlatformId, DevicePresetInfo> = {
  android: {
    id: 'android',
    title: 'Android (9 – 12+)',
    subtitle: 'Android Storage & WebView Access',
    defaultDeviceName: 'Android Phone / Tablet (9–12)',
    defaultFolderPath: '/storage/emulated/0/Documents/Studyspace',
    badge: 'Android 9–12+',
  },
  huawei: {
    id: 'huawei',
    title: 'Huawei & Independent OS',
    subtitle: 'HarmonyOS / EMUI / Petal · No GMS needed',
    defaultDeviceName: 'Huawei MatePad / Nova (HarmonyOS)',
    defaultFolderPath: '/storage/emulated/0/Huawei/Documents/Studyspace',
    badge: 'HarmonyOS / EMUI',
  },
  windows: {
    id: 'windows',
    title: 'Windows (9 – 12)',
    subtitle: 'Windows File Explorer Bridge (Win 9/10/11/12)',
    defaultDeviceName: 'Windows PC (Windows 9–12)',
    defaultFolderPath: 'C:\\Users\\Student\\Documents\\Studyspace',
    badge: 'Win 9–12',
  },
  macos: {
    id: 'macos',
    title: 'macOS & iPadOS',
    subtitle: 'Finder, Safari & iCloud Drive Bridge',
    defaultDeviceName: 'MacBook / iMac (macOS)',
    defaultFolderPath: '~/Documents/Studyspace',
    badge: 'macOS / Apple',
  },
};

export interface DetectedEnvironment {
  osLabel: string;
  browserLabel: string;
  formFactor: 'Mini Phone' | 'Phone' | 'Tablet' | 'Desktop';
  recommendedPlatform: PlatformId;
  isMacOS: boolean;
  isAppleMobile: boolean;
  isIndependentOS: boolean;
  isMiniPhone: boolean;
  isTablet: boolean;
  isTouchDevice: boolean;
  shortcutPrefix: 'Cmd' | 'Ctrl';
  viewportWidth: number;
  supportsSavePicker: boolean;
  supportsShare: boolean;
}

let polyfillsInstalled = false;

export function installCrossPlatformPolyfills(): void {
  if (polyfillsInstalled || typeof window === 'undefined') return;
  polyfillsInstalled = true;

  // crypto.randomUUID fallback (Android 9-11 Chrome < 92, older Huawei EMUI, non-HTTPS dev contexts)
  try {
    const gCrypto = globalThis.crypto;
    if (gCrypto && typeof gCrypto.randomUUID !== 'function') {
      const fallbackRandomUUID = (): `${string}-${string}-${string}-${string}-${string}` => {
        const bytes = new Uint8Array(16);
        if (typeof gCrypto.getRandomValues === 'function') {
          gCrypto.getRandomValues(bytes);
        } else {
          for (let i = 0; i < 16; i += 1) {
            bytes[i] = Math.floor(Math.random() * 256);
          }
        }
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(
          16,
          20
        )}-${hex.slice(20, 32)}`;
      };
      try {
        Object.defineProperty(gCrypto, 'randomUUID', {
          value: fallbackRandomUUID,
          configurable: true,
        });
      } catch {
        // Ignore read-only Crypto prototype on locked WebViews
      }
    }
  } catch {
    // Ignore
  }

  // AbortSignal.timeout fallback (Chrome < 103 on Android 9-12, Huawei Browser, Safari < 16)
  try {
    if (
      typeof AbortSignal !== 'undefined' &&
      typeof AbortController !== 'undefined' &&
      typeof (AbortSignal as unknown as { timeout?: (ms: number) => AbortSignal }).timeout !==
        'function'
    ) {
      Object.defineProperty(AbortSignal, 'timeout', {
        value: (ms: number): AbortSignal => {
          const controller = new AbortController();
          window.setTimeout(() => {
            try {
              controller.abort(new Error('TimeoutError'));
            } catch {
              controller.abort();
            }
          }, ms);
          return controller.signal;
        },
        configurable: true,
      });
    }
  } catch {
    // Ignore
  }

  // Array.prototype.at fallback (Chrome < 92, Safari < 15.4)
  try {
    if (typeof Array.prototype.at !== 'function') {
      Object.defineProperty(Array.prototype, 'at', {
        value: function at(this: unknown[], index: number) {
          const len = this.length >>> 0;
          const rel = Math.trunc(Number(index) || 0);
          const k = rel >= 0 ? rel : len + rel;
          return k >= 0 && k < len ? this[k] : undefined;
        },
        writable: true,
        configurable: true,
      });
    }
  } catch {
    // Ignore
  }

  // String.prototype.replaceAll fallback (Chrome < 85, Android 9/10 WebView, Safari < 13.1)
  try {
    if (typeof String.prototype.replaceAll !== 'function') {
      Object.defineProperty(String.prototype, 'replaceAll', {
        value: function replaceAll(this: string, search: string | RegExp, replacement: string) {
          if (search instanceof RegExp) {
            if (!search.global) {
              throw new TypeError('String.prototype.replaceAll called with a non-global RegExp');
            }
            return String(this).replace(search, replacement);
          }
          return String(this).split(String(search)).join(replacement);
        },
        writable: true,
        configurable: true,
      });
    }
  } catch {
    // Ignore
  }

  // Object.hasOwn fallback (Chrome < 93, Android 9-11, Safari < 15.4)
  try {
    const objCtor = Object as unknown as {
      hasOwn?: (target: object, key: PropertyKey) => boolean;
    };
    if (typeof objCtor.hasOwn !== 'function') {
      Object.defineProperty(Object, 'hasOwn', {
        value: (target: object, key: PropertyKey) =>
          Object.prototype.hasOwnProperty.call(target, key),
        configurable: true,
      });
    }
  } catch {
    // Ignore
  }

  // structuredClone fallback (Chrome < 98, Android 9-11, Safari < 15.4)
  try {
    if (typeof globalThis.structuredClone !== 'function') {
      Object.defineProperty(globalThis, 'structuredClone', {
        value: <T>(val: T): T => {
          if (val === null || typeof val !== 'object') return val;
          return JSON.parse(JSON.stringify(val)) as T;
        },
        configurable: true,
      });
    }
  } catch {
    // Ignore
  }
}

export function detectDeviceEnvironment(): DetectedEnvironment {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      osLabel: 'Desktop',
      browserLabel: 'Browser',
      formFactor: 'Desktop',
      recommendedPlatform: 'windows',
      isMacOS: false,
      isAppleMobile: false,
      isIndependentOS: false,
      isMiniPhone: false,
      isTablet: false,
      isTouchDevice: false,
      shortcutPrefix: 'Ctrl',
      viewportWidth: 1280,
      supportsSavePicker: false,
      supportsShare: false,
    };
  }

  const ua = navigator.userAgent || '';
  const lower = ua.toLowerCase();
  const width = window.innerWidth || document.documentElement?.clientWidth || 1024;
  const maxTouch = navigator.maxTouchPoints || 0;
  const isTouchDevice = 'ontouchstart' in window || maxTouch > 0;

  const isHuaweiOrHarmony =
    /huawei|harmonyos|hmscore|arkweb|huaweibrowser|petal/i.test(ua) ||
    /honor/i.test(ua);
  const isOtherIndependentAndroidBrand =
    /miui|hyperos|xiaomi|redmi|poco|coloros|oppo|realme|funtouch|vivo|oneplus|meizu/i.test(ua);
  const androidMatch = ua.match(/Android\s+(\d+(?:\.\d+)?)/i);
  const isAndroid = Boolean(androidMatch) || /android/i.test(lower);
  const isIPad = /ipad/i.test(lower) || (/macintosh/i.test(lower) && maxTouch > 1);
  const isIPhone = /iphone|ipod/i.test(lower);
  const isMacOS = (/macintosh|mac os x/i.test(lower) && !isIPad) || /darwin/i.test(lower);
  const isWindows = /windows|win32|win64|wow64/i.test(lower);

  let osLabel = 'Independent / Linux OS';
  let recommendedPlatform: PlatformId = 'windows';

  if (isHuaweiOrHarmony) {
    osLabel = /harmonyos/i.test(ua)
      ? 'Huawei HarmonyOS'
      : androidMatch
      ? `Huawei EMUI (Android ${androidMatch[1]})`
      : 'Huawei / Independent OS';
    recommendedPlatform = 'huawei';
  } else if (isIPad) {
    osLabel = 'iPadOS';
    recommendedPlatform = 'macos';
  } else if (isIPhone) {
    osLabel = 'iOS';
    recommendedPlatform = 'macos';
  } else if (isMacOS) {
    osLabel = 'macOS';
    recommendedPlatform = 'macos';
  } else if (isWindows) {
    if (/windows nt 10\.0|windows 11|windows 12/i.test(lower)) {
      osLabel = 'Windows 10 / 11 / 12';
    } else if (/windows nt 6\./i.test(lower)) {
      osLabel = 'Windows 7 / 8 / 8.1 / 9';
    } else {
      osLabel = 'Windows';
    }
    recommendedPlatform = 'windows';
  } else if (isAndroid) {
    const ver = androidMatch?.[1] || '';
    osLabel = isOtherIndependentAndroidBrand
      ? `Android ${ver} (OEM OS)`.trim()
      : ver
      ? `Android ${ver}`
      : 'Android';
    recommendedPlatform = 'android';
  }

  let browserLabel = 'Web Browser';
  if (/huaweibrowser/i.test(ua)) browserLabel = 'Huawei Browser';
  else if (/samsungbrowser/i.test(ua)) browserLabel = 'Samsung Internet';
  else if (/edg\//i.test(ua)) browserLabel = 'Microsoft Edge';
  else if (/opr\/|opera/i.test(ua)) browserLabel = 'Opera';
  else if (/firefox/i.test(ua)) browserLabel = 'Firefox';
  else if (/chrome|crios/i.test(ua)) browserLabel = 'Chrome / Chromium';
  else if (/safari/i.test(ua)) browserLabel = 'Safari';

  const isMiniPhone = width <= 385;
  const isTablet =
    isIPad ||
    (isTouchDevice && width >= 600 && width <= 1180) ||
    (!isTouchDevice && width >= 640 && width <= 1024);

  const formFactor: DetectedEnvironment['formFactor'] = isMiniPhone
    ? 'Mini Phone'
    : width < 640
    ? 'Phone'
    : isTablet
    ? 'Tablet'
    : 'Desktop';

  const supportsSavePicker =
    typeof (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function';
  const supportsShare = typeof navigator.share === 'function';

  return {
    osLabel,
    browserLabel,
    formFactor,
    recommendedPlatform,
    isMacOS,
    isAppleMobile: isIPad || isIPhone,
    isIndependentOS: isHuaweiOrHarmony || isOtherIndependentAndroidBrand || (!isWindows && !isMacOS && !isIPad && !isIPhone),
    isMiniPhone,
    isTablet,
    isTouchDevice,
    shortcutPrefix: isMacOS || isIPad ? 'Cmd' : 'Ctrl',
    viewportWidth: width,
    supportsSavePicker,
    supportsShare,
  };
}

export async function copyTextCrossPlatform(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea fallback for Android 9-10 / Huawei WebView
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    textarea.remove();
    return Boolean(copied);
  } catch {
    return false;
  }
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || 'download';
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  // Defer cleanup slightly longer so Android 9-12 & Huawei download managers grab the stream cleanly
  window.setTimeout(() => {
    try {
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      // Ignore cleanup failures
    }
  }, 5000);
}
