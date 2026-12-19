import { useCallback, useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

export const DOUBLE_TAP_WINDOW_MS = 320;
export const DOUBLE_TAP_MAX_DISTANCE_PX = 18;
export const LONG_PRESS_DELAY_MS = 500;
export const LONG_PRESS_CANCEL_MOVE_PX = 10;

export interface TapTrackerState {
  lastTapTime: number;
  lastTapX: number;
  lastTapY: number;
  lastTargetId?: string;
}

export function createTapTracker(): TapTrackerState {
  return {
    lastTapTime: 0,
    lastTapX: 0,
    lastTapY: 0,
    lastTargetId: undefined,
  };
}

/**
 * Pure helper for detecting touch double-taps without relying on browser double-click
 * (which is unreliable or triggers zoom on mobile touchscreens).
 */
export function registerTouchTap(
  tracker: TapTrackerState,
  x: number,
  y: number,
  now: number,
  targetId?: string
): { isDoubleTap: boolean; next: TapTrackerState } {
  const dt = now - tracker.lastTapTime;
  const dist = Math.hypot(x - tracker.lastTapX, y - tracker.lastTapY);
  const sameTarget = targetId === undefined || tracker.lastTargetId === targetId;

  if (
    sameTarget &&
    tracker.lastTapTime > 0 &&
    dt > 0 &&
    dt <= DOUBLE_TAP_WINDOW_MS &&
    dist <= DOUBLE_TAP_MAX_DISTANCE_PX
  ) {
    return {
      isDoubleTap: true,
      next: createTapTracker(),
    };
  }

  return {
    isDoubleTap: false,
    next: {
      lastTapTime: now,
      lastTapX: x,
      lastTapY: y,
      lastTargetId: targetId,
    },
  };
}

export function shouldCancelLongPress(
  startX: number,
  startY: number,
  currentX: number,
  currentY: number,
  thresholdPx: number = LONG_PRESS_CANCEL_MOVE_PX
): boolean {
  return Math.hypot(currentX - startX, currentY - startY) > thresholdPx;
}

export interface UseTouchGesturesOptions {
  /** Called on reliable touch single tap (delayed only if you want, or immediately on tap up) */
  onTap?: (e: ReactPointerEvent) => void;
  /** Called on reliable touch double tap (ignores mouse so desktop onDoubleClick stays untouched) */
  onDoubleTap?: (e: ReactPointerEvent) => void;
  /** Called on touch long press (~500ms without scroll movement) */
  onLongPress?: (clientX: number, clientY: number) => void;
  /** Optional target identity for double-tap matching */
  targetId?: string;
  /** Delay before long-press fires */
  longPressMs?: number;
  /** Disable gestures (e.g. while already editing) */
  disabled?: boolean;
}

/**
 * Provides touch-only pointer handlers for double-tap and long-press that:
 * - Never interfere with mouse events on desktop
 * - Cancel immediately on finger movement / scrolling (>10px)
 * - Suppress trailing synthetic clicks right after a long-press fires
 */
export function useTouchGestures({
  onTap,
  onDoubleTap,
  onLongPress,
  targetId,
  longPressMs = LONG_PRESS_DELAY_MS,
  disabled = false,
}: UseTouchGesturesOptions) {
  const tapTrackerRef = useRef<TapTrackerState>(createTapTracker());
  const timerRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const movedRef = useRef(false);
  const longPressedRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent) => {
      if (disabled || e.pointerType !== 'touch') return;
      clearTimer();
      activePointerIdRef.current = e.pointerId;
      startPosRef.current = { x: e.clientX, y: e.clientY };
      movedRef.current = false;
      longPressedRef.current = false;

      if (onLongPress) {
        const cx = e.clientX;
        const cy = e.clientY;
        timerRef.current = window.setTimeout(() => {
          if (movedRef.current || activePointerIdRef.current === null) return;
          longPressedRef.current = true;
          // Haptic cue on supported mobile devices
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            try {
              navigator.vibrate(14);
            } catch {
              // Ignore vibration denial
            }
          }
          onLongPress(cx, cy);
        }, longPressMs);
      }
    },
    [disabled, clearTimer, onLongPress, longPressMs]
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent) => {
      if (disabled || e.pointerType !== 'touch') return;
      if (activePointerIdRef.current !== e.pointerId || !startPosRef.current) return;
      if (shouldCancelLongPress(startPosRef.current.x, startPosRef.current.y, e.clientX, e.clientY)) {
        movedRef.current = true;
        clearTimer();
      }
    },
    [disabled, clearTimer]
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent) => {
      if (disabled || e.pointerType !== 'touch') return;
      if (activePointerIdRef.current !== e.pointerId) return;
      clearTimer();
      activePointerIdRef.current = null;

      if (longPressedRef.current || movedRef.current) {
        startPosRef.current = null;
        return;
      }

      const { isDoubleTap, next } = registerTouchTap(
        tapTrackerRef.current,
        e.clientX,
        e.clientY,
        Date.now(),
        targetId
      );
      tapTrackerRef.current = next;

      if (isDoubleTap && onDoubleTap) {
        onDoubleTap(e);
      } else if (onTap) {
        onTap(e);
      }
      startPosRef.current = null;
    },
    [disabled, clearTimer, targetId, onDoubleTap, onTap]
  );

  const onPointerCancel = useCallback(
    (e: ReactPointerEvent) => {
      if (e.pointerType !== 'touch') return;
      clearTimer();
      activePointerIdRef.current = null;
      startPosRef.current = null;
      movedRef.current = true;
    },
    [clearTimer]
  );

  const consumeLongPressFlag = useCallback(() => {
    if (longPressedRef.current) {
      longPressedRef.current = false;
      return true;
    }
    return false;
  }, []);

  return {
    touchHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
    },
    consumeLongPressFlag,
  };
}
