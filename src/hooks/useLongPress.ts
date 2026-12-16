import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';

const MOVE_THRESHOLD_PX = 10;
const CLICK_SUPPRESS_MS = 450;

export interface LongPressHandlers {
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerLeave: () => void;
  onPointerCancel: () => void;
  onClickCapture: (e: React.MouseEvent<HTMLElement>) => void;
  onContextMenu: (e: React.MouseEvent<HTMLElement>) => void;
}

function isExcludedTarget(target: EventTarget | null, currentTarget: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const excluded = target.closest('[data-no-long-press]');
  if (!excluded) return false;
  if (currentTarget instanceof Node) {
    return currentTarget.contains(excluded);
  }
  return true;
}

function triggerHaptic() {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(18);
    } catch {
      // Ignore browsers that block vibration without prior gesture
    }
  }
}

/**
 * Reusable long-press (and desktop right-click) detector for lists of items.
 * Cancels automatically when scrolling past 10px, ignores nested buttons marked
 * with `data-no-long-press`, and suppresses the synthetic click that follows a hold.
 */
export function useLongPressList<T extends string | number>(
  onLongPress?: (id: T) => void,
  delay = 480
) {
  const [pressingId, setPressingId] = useState<T | null>(null);
  const timerRef = useRef<number | null>(null);
  const resetTriggerTimerRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const triggeredIdRef = useRef<T | null>(null);
  const callbackRef = useRef(onLongPress);

  useEffect(() => {
    callbackRef.current = onLongPress;
  }, [onLongPress]);

  const clearPressTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startPosRef.current = null;
    setPressingId(null);
  }, []);

  useEffect(() => {
    if (!onLongPress) {
      clearPressTimer();
    }
  }, [onLongPress, clearPressTimer]);

  const markTriggered = useCallback((id: T) => {
    clearPressTimer();
    triggeredIdRef.current = id;
    if (resetTriggerTimerRef.current !== null) {
      window.clearTimeout(resetTriggerTimerRef.current);
    }
    resetTriggerTimerRef.current = window.setTimeout(() => {
      triggeredIdRef.current = null;
      resetTriggerTimerRef.current = null;
    }, CLICK_SUPPRESS_MS);
    triggerHaptic();
    callbackRef.current?.(id);
  }, [clearPressTimer]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (resetTriggerTimerRef.current !== null) window.clearTimeout(resetTriggerTimerRef.current);
    };
  }, []);

  const bind = useCallback(
    (id: T): Partial<LongPressHandlers> => {
      const onClickCapture = (e: React.MouseEvent<HTMLElement>) => {
        if (triggeredIdRef.current === id) {
          e.preventDefault();
          e.stopPropagation();
          triggeredIdRef.current = null;
          if (resetTriggerTimerRef.current !== null) {
            window.clearTimeout(resetTriggerTimerRef.current);
            resetTriggerTimerRef.current = null;
          }
        }
      };

      if (!onLongPress) {
        return { onClickCapture };
      }

      return {
        onPointerDown: (e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          if (isExcludedTarget(e.target, e.currentTarget)) return;
          clearPressTimer();
          triggeredIdRef.current = null;
          startPosRef.current = { x: e.clientX, y: e.clientY };
          setPressingId(id);
          timerRef.current = window.setTimeout(() => {
            markTriggered(id);
          }, delay);
        },
        onPointerMove: (e) => {
          if (timerRef.current === null || !startPosRef.current) return;
          const dx = e.clientX - startPosRef.current.x;
          const dy = e.clientY - startPosRef.current.y;
          if (Math.hypot(dx, dy) > MOVE_THRESHOLD_PX) {
            clearPressTimer();
          }
        },
        onPointerUp: clearPressTimer,
        onPointerLeave: clearPressTimer,
        onPointerCancel: clearPressTimer,
        onClickCapture,
        onContextMenu: (e) => {
          if (isExcludedTarget(e.target, e.currentTarget)) return;
          e.preventDefault();
          if (triggeredIdRef.current !== id) {
            markTriggered(id);
          } else {
            clearPressTimer();
          }
        },
      };
    },
    [onLongPress, clearPressTimer, markTriggered, delay]
  );

  return { pressingId, bind };
}
