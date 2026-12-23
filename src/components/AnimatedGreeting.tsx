import React, { useEffect, useMemo, useState } from 'react';
import { Moon, Sun, Sunrise, Sunset } from 'lucide-react';

interface AnimatedGreetingProps {
  firstName?: string;
}

type DayPeriod = 'morning' | 'afternoon' | 'evening' | 'night';

interface PeriodConfig {
  period: DayPeriod;
  greeting: string;
  label: string;
}

function getPeriodConfig(date: Date): PeriodConfig {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) {
    return { period: 'morning', greeting: 'Good morning', label: 'Morning session' };
  }
  if (hour >= 12 && hour < 18) {
    return { period: 'afternoon', greeting: 'Good afternoon', label: 'Afternoon session' };
  }
  if (hour >= 18 && hour < 22) {
    return { period: 'evening', greeting: 'Good evening', label: 'Evening session' };
  }
  return { period: 'night', greeting: 'Good night', label: 'Late-night session' };
}

function formatClock(date: Date): string {
  try {
    const day = date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    return `${day} · ${time}`;
  } catch {
    return '';
  }
}

const SUBTITLES = [
  'Coursework files, web previews, and code studio.',
  'Everything saved cleanly across your devices.',
  'Tap the greeting anytime to cycle messages.',
];

const EXTRA_GREETINGS = ['Welcome back', 'Ready to build', 'Focus mode on'];

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function AnimatedGreeting({ firstName }: AnimatedGreetingProps) {
  const [now, setNow] = useState<Date>(() => new Date());
  const [cycleIndex, setCycleIndex] = useState(0);
  const [subtitleIndex, setSubtitleIndex] = useState(0);
  const [typedCount, setTypedCount] = useState(() =>
    prefersReducedMotion() ? 999 : 0
  );
  const [replayKey, setReplayKey] = useState(0);

  const periodConfig = useMemo(() => getPeriodConfig(now), [now]);
  const greetingOptions = useMemo(
    () => [periodConfig.greeting, ...EXTRA_GREETINGS],
    [periodConfig.greeting]
  );
  const activeGreeting = greetingOptions[cycleIndex % greetingOptions.length];
  const displayName = (firstName || 'Student').trim() || 'Student';

  // Keep clock and time-of-day greeting live
  useEffect(() => {
    const updateClock = () => setNow(new Date());
    const timer = window.setInterval(updateClock, 15000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') updateClock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Typewriter reveal for the active greeting phrase
  useEffect(() => {
    if (prefersReducedMotion()) {
      setTypedCount(activeGreeting.length);
      return;
    }
    setTypedCount(0);
    let current = 0;
    const stepMs = 46;
    const startDelay = window.setTimeout(() => {
      const interval = window.setInterval(() => {
        current += 1;
        setTypedCount(current);
        if (current >= activeGreeting.length) {
          window.clearInterval(interval);
        }
      }, stepMs);
      cleanupInterval = () => window.clearInterval(interval);
    }, 90);

    let cleanupInterval: (() => void) | null = null;
    return () => {
      window.clearTimeout(startDelay);
      if (cleanupInterval) cleanupInterval();
    };
  }, [activeGreeting, replayKey]);

  // Smoothly cycle the concise subtitle line every 6 seconds
  useEffect(() => {
    const timer = window.setInterval(() => {
      setSubtitleIndex((prev) => (prev + 1) % SUBTITLES.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, []);

  const handleCycleGreeting = () => {
    setCycleIndex((prev) => (prev + 1) % greetingOptions.length);
    setReplayKey((prev) => prev + 1);
  };

  const isTypingDone = typedCount >= activeGreeting.length;
  const visibleGreeting = activeGreeting.slice(0, typedCount);
  const clockText = formatClock(now);

  const PeriodIcon =
    periodConfig.period === 'morning'
      ? Sunrise
      : periodConfig.period === 'afternoon'
      ? Sun
      : periodConfig.period === 'evening'
      ? Sunset
      : Moon;

  const iconMotionClass =
    periodConfig.period === 'afternoon'
      ? 'greeting-icon-spin'
      : 'greeting-icon-float';

  return (
    <section className="mx-auto max-w-4xl pt-3 text-center sm:pt-5 md:pt-9">
      <div className="greeting-rise inline-flex flex-wrap items-center justify-center gap-2 font-mono text-[11px] font-medium text-[#8f5b06] dark:text-[#eab347] sm:text-xs">
        <span className="inline-flex items-center gap-1.5">
          <PeriodIcon className={`h-3.5 w-3.5 shrink-0 ${iconMotionClass}`} aria-hidden="true" />
          <span>{periodConfig.label}</span>
        </span>
        {clockText && (
          <>
            <span className="opacity-45" aria-hidden="true">
              ·
            </span>
            <time dateTime={now.toISOString()} className="text-[#575147] dark:text-[#a39d91]">
              {clockText}
            </time>
          </>
        )}
      </div>

      <h1 className="mt-3 font-display text-2xl font-extrabold tracking-tight text-[#181715] dark:text-[#f2eee4] sm:text-4xl md:text-5xl">
        <button
          type="button"
          onClick={handleCycleGreeting}
          title="Click to animate and switch greeting"
          aria-label={`${activeGreeting}, ${displayName}. Click to switch greeting.`}
          className="group inline-flex flex-wrap items-baseline justify-center gap-x-[0.22em] rounded-md px-1.5 py-0.5 text-center transition-transform duration-150 hover:scale-[1.01] focus-visible:outline-2 focus-visible:outline-offset-4 active:scale-[0.99]"
        >
          <span className="relative inline-flex items-baseline">
            <span className="sr-only">{activeGreeting}</span>
            <span aria-hidden="true" className="min-h-[1.1em] whitespace-pre-wrap">
              {visibleGreeting}
            </span>
            {!isTypingDone && (
              <span
                aria-hidden="true"
                className="greeting-cursor ml-[2px] inline-block h-[0.82em] w-[3px] translate-y-[0.06em] rounded-[1px] bg-[#8f5b06] dark:bg-[#eab347]"
              />
            )}
            <span
              aria-hidden="true"
              className={`transition-opacity duration-200 ${isTypingDone ? 'opacity-100' : 'opacity-0'}`}
            >
              ,
            </span>
          </span>

          <span
            key={`${replayKey}-${cycleIndex}`}
            className="greeting-name-pop relative inline-block text-[#8f5b06] dark:text-[#eab347]"
          >
            {displayName}
            <span
              aria-hidden="true"
              className="greeting-underline block h-[3px] w-full rounded-full bg-[#8f5b06]/75 dark:bg-[#eab347]/80"
            />
          </span>

          {isTypingDone && (
            <span
              aria-hidden="true"
              className="greeting-cursor -ml-1 inline-block h-[0.78em] w-[3px] translate-y-[0.08em] rounded-[1px] bg-[#8f5b06]/85 dark:bg-[#eab347]/90"
            />
          )}
        </button>
      </h1>

      <div className="mx-auto mt-2.5 flex min-h-[1.5rem] max-w-xl items-center justify-center overflow-hidden">
        <p
          key={subtitleIndex}
          className="greeting-subtitle-fade text-xs text-[#575147] dark:text-[#a39d91] sm:text-sm"
        >
          {SUBTITLES[subtitleIndex]}
        </p>
      </div>
    </section>
  );
}
