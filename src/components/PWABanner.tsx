import React, { useState } from 'react';
import { Download, Smartphone, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="retro-btn-primary px-3 py-1.5 text-xs"
      >
        <Download className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Save Website</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="retro-btn-secondary px-3 py-1.5 text-xs"
        >
          <Smartphone className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
          <span className="hidden sm:inline">Save on iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
            <div className="ios-card w-full max-w-sm overflow-hidden">
              <div className="retro-chrome-bar">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="retro-pip-accent" />
                  <span className="retro-pip" />
                  <span className="retro-pip" />
                </div>
                <span className="font-mono text-[11px] text-[#575147] dark:text-[#a39d91]">
                  Website shortcut
                </span>
              </div>
              <div className="p-6">
                <h3 className="font-display text-lg font-bold text-[#181715] dark:text-[#f0ece2]">
                  Save website on iPhone / iPad
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#575147] dark:text-[#b5afa2]">
                  1. Tap the <strong>Share</strong> button in the Safari toolbar.
                  <br />
                  2. Scroll down and tap <strong>Add to Home Screen</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="retro-btn-primary mt-4 w-full py-2.5 text-sm"
                >
                  Got it
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      style={{ bottom: 'calc(4.75rem + env(safe-area-inset-bottom, 0px))' }}
      className="fixed left-2.5 z-50 flex max-w-[calc(100vw-1.25rem)] items-center gap-2 rounded-lg border-[1.5px] border-[#181715] bg-[#e3a82b] px-3 py-1.5 font-mono text-[11px] font-semibold text-[#181715] shadow-[3px_3px_0_#181715] sm:left-4 sm:px-3.5 sm:py-2 sm:text-xs"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">Offline · Files &amp; JS/HTML still run</span>
    </div>
  );
};
