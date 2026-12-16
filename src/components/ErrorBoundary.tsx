import React from 'react';
import {
  repairCorruptedIndexedDb,
  repairCorruptedLocalStorage,
} from '../utils/workspaceRecovery';

interface ErrorBoundaryState {
  hasError: boolean;
  recovering: boolean;
}

const MAX_AUTO_RECOVERIES = 2;
const RECOVERY_WINDOW_MS = 10_000;

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  private recoveryTimestamps: number[] = [];
  private retryTimer: number | null = null;

  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, recovering: false };
  }

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { hasError: true };
  }

  componentDidCatch(): void {
    repairCorruptedLocalStorage();
    void repairCorruptedIndexedDb();

    const now = Date.now();
    this.recoveryTimestamps = this.recoveryTimestamps.filter(
      (ts) => now - ts < RECOVERY_WINDOW_MS
    );

    if (this.recoveryTimestamps.length < MAX_AUTO_RECOVERIES) {
      this.recoveryTimestamps.push(now);
      this.setState({ recovering: true });
      if (this.retryTimer !== null) {
        window.clearTimeout(this.retryTimer);
      }
      this.retryTimer = window.setTimeout(() => {
        this.retryTimer = null;
        this.setState({ hasError: false, recovering: false });
      }, 60);
    } else {
      this.setState({ recovering: false });
    }
  }

  componentWillUnmount(): void {
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
    }
  }

  private handleManualRetry = () => {
    repairCorruptedLocalStorage();
    this.recoveryTimestamps = [];
    this.setState({ hasError: false, recovering: false });
  };

  private handleReload = () => {
    repairCorruptedLocalStorage();
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="grid min-h-screen place-items-center bg-[#ebe5d8] p-6 text-[#181715] dark:bg-[#111214] dark:text-[#f0ece2]">
          <div className="ios-card w-full max-w-md overflow-hidden">
            <div className="retro-chrome-bar">
              <div className="flex items-center gap-2">
                <span className="retro-pip-accent" />
                <span className="retro-pip" />
                <span className="retro-pip" />
                <span className="ml-1 font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
                  Workspace recovery
                </span>
              </div>
            </div>
            <div className="p-6">
              <h1 className="font-display text-xl font-bold text-[#181715] dark:text-[#f0ece2]">
                {this.state.recovering ? 'Restoring your workspace…' : 'Something went wrong'}
              </h1>
              <p className="mt-2 text-sm leading-6 text-[#575147] dark:text-[#a39d91]">
                {this.state.recovering
                  ? 'We detected an unexpected issue and are checking saved data automatically.'
                  : 'We checked your saved workspace data and tried to recover automatically, but this view still could not load. Your protected files remain safe.'}
              </p>
              {!this.state.recovering && (
                <div className="mt-5 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={this.handleManualRetry}
                    className="retro-btn-primary px-4 py-2 text-xs"
                  >
                    Try again
                  </button>
                  <button
                    type="button"
                    onClick={this.handleReload}
                    className="retro-btn-secondary px-4 py-2 text-xs"
                  >
                    Reload workspace
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
