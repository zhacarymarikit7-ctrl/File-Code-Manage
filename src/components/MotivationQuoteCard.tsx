import React, { useCallback, useEffect, useState } from 'react';
import { Quote, RefreshCw } from 'lucide-react';

interface MotivationQuote {
  text: string;
  author: string;
}

const MOTIVATION_QUOTES: MotivationQuote[] = [
  {
    text: 'Small steps every day add up to results you once thought were out of reach.',
    author: 'Studyspace Daily',
  },
  {
    text: 'The secret of getting ahead is getting started. Break complex tasks into small manageable steps, and begin with the first one.',
    author: 'Mark Twain',
  },
  {
    text: 'Success is the sum of small efforts, repeated day in and day out.',
    author: 'Robert Collier',
  },
  {
    text: 'First, solve the problem. Then, write the code.',
    author: 'John Johnson',
  },
  {
    text: 'Do not wait to strike till the iron is hot; make it hot by striking.',
    author: 'William Butler Yeats',
  },
  {
    text: 'Education is the passport to the future, for tomorrow belongs to those who prepare for it today.',
    author: 'Malcolm X',
  },
  {
    text: 'Believe you can and you are halfway there.',
    author: 'Theodore Roosevelt',
  },
  {
    text: 'Every expert was once a beginner who refused to quit after the first error.',
    author: 'Studyspace Daily',
  },
  {
    text: 'It always seems impossible until it is done.',
    author: 'Nelson Mandela',
  },
  {
    text: 'Discipline is choosing between what you want now and what you want most.',
    author: 'Abraham Lincoln',
  },
  {
    text: 'Consistency beats intensity. Twenty focused minutes today builds momentum for tomorrow.',
    author: 'Studyspace Daily',
  },
  {
    text: 'Mistakes are proof that you are trying and learning something new.',
    author: 'Jennifer Lim',
  },
  {
    text: 'Focus on being productive instead of busy.',
    author: 'Tim Ferriss',
  },
  {
    text: 'Your future is created by what you do today, not tomorrow.',
    author: 'Robert Kiyosaki',
  },
  {
    text: 'Great things are done by a series of small things brought together.',
    author: 'Vincent van Gogh',
  },
  {
    text: 'Simplicity is the soul of efficiency.',
    author: 'Austin Freeman',
  },
  {
    text: 'Learning never exhausts the mind; it sharpens it for the challenges ahead.',
    author: 'Leonardo da Vinci',
  },
  {
    text: 'Start where you are. Use what you have. Do what you can.',
    author: 'Arthur Ashe',
  },
  {
    text: 'Fall seven times, stand up eight.',
    author: 'Japanese Proverb',
  },
  {
    text: 'Stay curious, keep building, and trust the progress you cannot see yet.',
    author: 'Studyspace Daily',
  },
];

const THIRTY_MINUTES_MS = 30 * 60 * 1000;
const STORAGE_KEY = 'studyspace_motivation_quote';

interface StoredQuoteState {
  index: number;
  updatedAt: number;
}

function pickRandomIndex(excludeIndex?: number): number {
  if (MOTIVATION_QUOTES.length <= 1) return 0;
  let next = Math.floor(Math.random() * MOTIVATION_QUOTES.length);
  while (next === excludeIndex) {
    next = Math.floor(Math.random() * MOTIVATION_QUOTES.length);
  }
  return next;
}

function loadQuoteState(): StoredQuoteState {
  const now = Date.now();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredQuoteState>;
      if (
        typeof parsed.index === 'number' &&
        parsed.index >= 0 &&
        parsed.index < MOTIVATION_QUOTES.length &&
        typeof parsed.updatedAt === 'number' &&
        now - parsed.updatedAt < THIRTY_MINUTES_MS
      ) {
        return { index: parsed.index, updatedAt: parsed.updatedAt };
      }
      const nextIndex = pickRandomIndex(
        typeof parsed.index === 'number' ? parsed.index : undefined
      );
      const fresh = { index: nextIndex, updatedAt: now };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
      return fresh;
    }
  } catch {
    // Ignore storage errors
  }
  const initial = { index: pickRandomIndex(), updatedAt: now };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
  } catch {
    // Ignore storage errors
  }
  return initial;
}

function formatRemainingMinutes(updatedAt: number, now: number): string {
  const remainingMs = Math.max(0, THIRTY_MINUTES_MS - (now - updatedAt));
  const mins = Math.ceil(remainingMs / 60000);
  if (mins <= 1) return 'Next quote in < 1 min';
  return `Next quote in ${mins} min`;
}

export function MotivationQuoteCard({
  onViewAllFiles,
}: {
  onViewAllFiles: () => void;
}) {
  const [quoteState, setQuoteState] = useState<StoredQuoteState>(() => loadQuoteState());
  const [now, setNow] = useState<number>(() => Date.now());

  const rotateQuote = useCallback(() => {
    setQuoteState((prev) => {
      const next: StoredQuoteState = {
        index: pickRandomIndex(prev.index),
        updatedAt: Date.now(),
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    setNow(Date.now());
  }, []);

  useEffect(() => {
    const tick = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      setQuoteState((prev) => {
        if (current - prev.updatedAt >= THIRTY_MINUTES_MS) {
          const next: StoredQuoteState = {
            index: pickRandomIndex(prev.index),
            updatedAt: current,
          };
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
          } catch {
            // Ignore storage errors
          }
          return next;
        }
        return prev;
      });
    }, 15000);

    return () => window.clearInterval(tick);
  }, []);

  const currentQuote = MOTIVATION_QUOTES[quoteState.index] || MOTIVATION_QUOTES[0];

  return (
    <section>
      <div className="ios-line mb-4 flex items-end justify-between border-b pb-3">
        <div>
          <div className="font-mono text-xs font-medium text-[#8f5b06] dark:text-[#eab347]">
            Daily mindset
          </div>
          <h2 className="mt-0.5 font-display text-xl font-bold tracking-tight text-[#181715] dark:text-[#f0ece2]">
            Motivation quote
          </h2>
        </div>
        <button
          type="button"
          onClick={onViewAllFiles}
          className="text-sm font-semibold text-[#181715] underline-offset-4 hover:text-[#8f5b06] hover:underline dark:text-[#eab347] dark:hover:text-[#f4c96b]"
        >
          View all files →
        </button>
      </div>

      <div className="ios-card overflow-hidden">
        <div className="retro-chrome-bar">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="retro-pip-accent" />
            <span className="retro-pip" />
            <span className="retro-pip" />
          </div>
          <span className="truncate font-mono text-[11px] font-medium text-[#575147] dark:text-[#a39d91]">
            Daily note · Auto-rotates every 30 min
          </span>
        </div>

        <div className="p-6 md:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-md border-[1.5px] border-[#181715] bg-[#181715] text-[#f4c96b] shadow-[2px_2px_0_rgba(24,23,21,0.24)] dark:border-[#eab347]/60 dark:bg-[#eab347] dark:text-[#141311] dark:shadow-[0_2px_0_#07080a]">
                <Quote className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <blockquote className="font-quote text-xl font-bold italic leading-relaxed text-[#181715] dark:text-[#f0ece2] md:text-2xl">
                  “{currentQuote.text}”
                </blockquote>
                <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#575147] dark:text-[#a39d91]">
                  <span className="font-semibold text-[#181715] dark:text-[#eab347]">
                    — {currentQuote.author}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{formatRemainingMinutes(quoteState.updatedAt, now)}</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={rotateQuote}
              title="Show another random quote"
              className="retro-btn-secondary self-start px-3.5 py-2 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#8f5b06] dark:text-[#eab347]" />
              <span>New quote</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
