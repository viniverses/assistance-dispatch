"use client";

import { useEffect, useRef, useState } from "react";

export interface UseAnimatedProgressOptions {
  active: boolean;
  completed?: boolean;
  durationMs: number;
  startedAtIso?: string | null;
  maxCatchUpMs?: number;
  reducedMotion: boolean;
  resetKey: string | null;
}

export function useAnimatedProgress({
  active,
  completed = false,
  durationMs,
  startedAtIso,
  maxCatchUpMs = 1800,
  reducedMotion,
  resetKey,
}: UseAnimatedProgressOptions): number {
  const [state, setState] = useState<{ key: string | null; value: number }>({
    key: resetKey,
    value: completed ? 1 : 0,
  });
  const currentRef = useRef<{ key: string | null; value: number }>({
    key: resetKey,
    value: completed ? 1 : 0,
  });

  useEffect(() => {
    const isSameKey = currentRef.current.key === resetKey;
    const startValue = isSameKey ? currentRef.current.value : 0;

    if (completed) {
      if (!isSameKey || reducedMotion || startValue >= 0.999) {
        currentRef.current = { key: resetKey, value: 1 };
        const rafId = requestAnimationFrame(() => {
          setState({ key: resetKey, value: 1 });
        });
        return () => cancelAnimationFrame(rafId);
      }

      const remaining = 1 - startValue;
      const finishMs = Math.min(
        maxCatchUpMs,
        Math.max(400, remaining * Math.min(durationMs, 4000)),
      );
      let rafId = 0;
      const startTime = performance.now();

      const tick = (now: number) => {
        const linear = Math.min((now - startTime) / finishMs, 1);
        const eased = 1 - Math.pow(1 - linear, 1.25);
        const value = startValue + remaining * eased;
        currentRef.current = { key: resetKey, value };
        setState({ key: resetKey, value });

        if (linear < 1) {
          rafId = requestAnimationFrame(tick);
        }
      };

      rafId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafId);
    }

    if (!active) {
      currentRef.current = { key: resetKey, value: 0 };
      const rafId = requestAnimationFrame(() => {
        setState({ key: resetKey, value: 0 });
      });
      return () => cancelAnimationFrame(rafId);
    }

    if (reducedMotion) {
      currentRef.current = { key: resetKey, value: 0.85 };
      const rafId = requestAnimationFrame(() => {
        setState({ key: resetKey, value: 0.85 });
      });
      return () => cancelAnimationFrame(rafId);
    }

    const anchoredEpochMs = startedAtIso ? Date.parse(startedAtIso) : Number.NaN;
    const useWallClockAnchor = Number.isFinite(anchoredEpochMs) && durationMs > 0;

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      if (useWallClockAnchor) {
        const elapsedMs = Math.max(0, Date.now() - anchoredEpochMs);
        const linear = Math.min(elapsedMs / durationMs, 1);
        currentRef.current = { key: resetKey, value: linear };
        setState({ key: resetKey, value: linear });

        if (linear < 1) {
          rafId = requestAnimationFrame(tick);
        }
        return;
      }

      const elapsed = now - startTime;
      const linear = Math.min(elapsed / durationMs, 1);
      const eased = 1 - Math.pow(1 - linear, 1.4);
      currentRef.current = { key: resetKey, value: eased };
      setState({ key: resetKey, value: eased });

      if (linear < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [active, completed, durationMs, startedAtIso, maxCatchUpMs, reducedMotion, resetKey]);

  if (state.key !== resetKey) {
    return completed ? 1 : 0;
  }
  return state.value;
}
