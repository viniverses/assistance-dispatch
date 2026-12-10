"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Car, Truck } from "lucide-react";
import {
  MapRoute,
  MarkerContent,
  RouteMarker,
  RouteProgress,
} from "@/components/ui/map";
import {
  SERVICE_LABELS,
  type AssistanceRequestStatus,
  type ServiceType,
} from "@/lib/api";
import type { RouteGeometry } from "@/lib/routing";

export interface AnimationPhaseReport {
  hasReachedOrigin: boolean;
  isApproachFinished: boolean;
  isWaitingAtOrigin: boolean;
  isWaitingAtDestination: boolean;
  isCompletionRevealed: boolean;
  effectiveBannerStatus: AssistanceRequestStatus | undefined;
}

function useAnimatedProgress({
  active,
  completed = false,
  durationMs,
  reducedMotion,
  resetKey,
}: {
  active: boolean;
  completed?: boolean;
  durationMs: number;
  reducedMotion: boolean;
  resetKey: string | null;
}) {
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
      const finishMs = Math.max(400, remaining * durationMs);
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

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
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
  }, [active, completed, durationMs, reducedMotion, resetKey]);

  if (state.key !== resetKey) {
    return completed ? 1 : 0;
  }
  return state.value;
}

/**
 * Isolated animated route layer so 60fps requestAnimationFrame updates do not
 * re-render DispatchMap, static markers, camera sync, or HUD pills.
 */
export const AnimatedDispatchRoutes = memo(function AnimatedDispatchRoutes({
  activeRequestId,
  activeStatus,
  activeServiceType,
  isLiveTracking,
  shouldReduceMotion,
  visibleRoute,
  approachRouteKey,
  approachGeometry,
  onPhaseChange,
}: {
  activeRequestId: string | null;
  activeStatus: AssistanceRequestStatus | undefined;
  activeServiceType: ServiceType;
  isLiveTracking: boolean;
  shouldReduceMotion: boolean;
  visibleRoute: RouteGeometry | null;
  approachRouteKey: string | null;
  approachGeometry: RouteGeometry | null;
  onPhaseChange: (report: AnimationPhaseReport) => void;
}) {
  const [originHoldReadyKey, setOriginHoldReadyKey] = useState<string | null>(null);
  const originArrivedAtRef = useRef<{ key: string; at: number } | null>(null);
  const [completionReadyKey, setCompletionReadyKey] = useState<string | null>(null);
  const arrivedAtRef = useRef<{ key: string; at: number } | null>(null);

  const isAccepted = activeStatus === "Accepted";
  const isInProgress = activeStatus === "InProgress";
  const isCompleted = activeStatus === "Completed";
  const hasMainRoute = Boolean(visibleRoute && visibleRoute.coordinates.length >= 2);
  const hasTrackedApproach = Boolean(
    approachRouteKey &&
      (isAccepted || isInProgress || isCompleted) &&
      approachGeometry &&
      approachGeometry.coordinates.length >= 2,
  );
  const completionCycleKey = activeRequestId
    ? `${activeRequestId}:${approachRouteKey ?? "none"}`
    : null;

  const approachProgress = useAnimatedProgress({
    active: isAccepted && hasTrackedApproach,
    completed: (isInProgress || isCompleted) && hasTrackedApproach,
    durationMs: 7000,
    reducedMotion: shouldReduceMotion,
    resetKey: approachRouteKey,
  });

  const hasReachedOrigin = hasTrackedApproach && approachProgress >= 0.99;

  // Hold at pick-up origin for 3s after the provider arrives before starting Phase 2
  useEffect(() => {
    if (!approachRouteKey || !isLiveTracking || !hasTrackedApproach) {
      return;
    }

    if (!hasReachedOrigin) {
      if (originArrivedAtRef.current?.key === approachRouteKey) {
        originArrivedAtRef.current = null;
      }
      return;
    }

    if (originArrivedAtRef.current?.key !== approachRouteKey) {
      originArrivedAtRef.current = { key: approachRouteKey, at: performance.now() };
    }

    if (!isInProgress && !isCompleted) {
      return;
    }

    const elapsedMs = performance.now() - originArrivedAtRef.current.at;
    const remainingHoldMs = Math.max(0, 3000 - elapsedMs);
    const timerId = window.setTimeout(() => {
      setOriginHoldReadyKey(approachRouteKey);
    }, remainingHoldMs);

    return () => window.clearTimeout(timerId);
  }, [
    approachRouteKey,
    isLiveTracking,
    hasTrackedApproach,
    hasReachedOrigin,
    isInProgress,
    isCompleted,
  ]);

  const isApproachFinished =
    !hasTrackedApproach ||
    (hasReachedOrigin && (!isLiveTracking || originHoldReadyKey === approachRouteKey));
  const isWaitingAtOrigin =
    hasReachedOrigin && (isAccepted || ((isInProgress || isCompleted) && !isApproachFinished));
  const showApproachLayer = Boolean(
    hasTrackedApproach && (isAccepted || !isApproachFinished) && approachGeometry,
  );

  const rawTripProgress = useAnimatedProgress({
    active: isInProgress && isApproachFinished && hasMainRoute,
    completed: isCompleted && isApproachFinished && hasMainRoute,
    durationMs: 12000,
    reducedMotion: shouldReduceMotion,
    resetKey: completionCycleKey,
  });

  const tripProgress =
    (isInProgress || isCompleted) && isApproachFinished ? rawTripProgress : undefined;
  const hasReachedDestination =
    isApproachFinished &&
    (hasMainRoute
      ? (isInProgress || isCompleted) && (tripProgress ?? 0) >= 0.99
      : isInProgress || isCompleted);

  // Hold Completed visual state for 3s after the vehicle arrives at the destination
  useEffect(() => {
    if (!completionCycleKey || !isLiveTracking) {
      return;
    }

    if (!hasReachedDestination) {
      if (arrivedAtRef.current?.key === completionCycleKey) {
        arrivedAtRef.current = null;
      }
      return;
    }

    if (arrivedAtRef.current?.key !== completionCycleKey) {
      arrivedAtRef.current = { key: completionCycleKey, at: performance.now() };
    }

    if (!isCompleted) {
      return;
    }

    const elapsedMs = performance.now() - arrivedAtRef.current.at;
    const remainingHoldMs = Math.max(0, 3000 - elapsedMs);
    const timerId = window.setTimeout(() => {
      setCompletionReadyKey(completionCycleKey);
    }, remainingHoldMs);

    return () => window.clearTimeout(timerId);
  }, [completionCycleKey, isLiveTracking, isCompleted, hasReachedDestination]);

  const isCompletionRevealed =
    isCompleted &&
    isApproachFinished &&
    (!isLiveTracking || (hasReachedDestination && completionReadyKey === completionCycleKey));

  const isAnimatingTrip =
    isApproachFinished && (isInProgress || isCompleted) && !hasReachedDestination;
  const isWaitingAtDestination =
    hasReachedDestination && (isInProgress || (isCompleted && !isCompletionRevealed));

  const effectiveBannerStatus: AssistanceRequestStatus | undefined =
    (isInProgress || isCompleted) && !isApproachFinished
      ? "Accepted"
      : isCompleted && !isCompletionRevealed
        ? "InProgress"
        : activeStatus;

  useEffect(() => {
    onPhaseChange({
      hasReachedOrigin,
      isApproachFinished,
      isWaitingAtOrigin,
      isWaitingAtDestination,
      isCompletionRevealed,
      effectiveBannerStatus,
    });
  }, [
    onPhaseChange,
    hasReachedOrigin,
    isApproachFinished,
    isWaitingAtOrigin,
    isWaitingAtDestination,
    isCompletionRevealed,
    effectiveBannerStatus,
  ]);

  const ActiveVehicleIcon = activeServiceType === "Taxi" ? Car : Truck;
  const serviceBadgeLabel =
    activeServiceType === "TowTruck" ? "Tow" : SERVICE_LABELS[activeServiceType];

  return (
    <>
      {/* Phase 1 (Accepted): Provider driving along real streets to pick-up origin */}
      {showApproachLayer && approachGeometry && (
        <MapRoute
          id="provider-approach"
          coordinates={approachGeometry.coordinates}
          color="#d4d4d8"
          width={4}
          opacity={0.9}
          dashArray={approachGeometry.isRoadRoute ? undefined : [2, 2]}
          progress={approachProgress}
        >
          <RouteProgress color="#18181b" width={4.5} opacity={1} />
          <RouteMarker at="progress">
            <MarkerContent>
              <div className="flex flex-col items-center">
                <div className="mb-1.5 whitespace-nowrap rounded-full bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold text-zinc-900 shadow-md ring-1 ring-zinc-950/10">
                  {hasReachedOrigin ? "At pick-up" : "Arriving"}
                </div>
                <div className="relative flex items-center justify-center">
                  {!hasReachedOrigin && (
                    <span className="radar-ring pointer-events-none absolute h-12 w-12 rounded-full bg-zinc-950/25" />
                  )}
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-zinc-950 text-white shadow-lg ring-2 ring-white">
                    <ActiveVehicleIcon size={18} strokeWidth={2} absoluteStrokeWidth />
                  </div>
                </div>
              </div>
            </MarkerContent>
          </RouteMarker>
        </MapRoute>
      )}

      {/* Soft luminous violet halo under main route */}
      {visibleRoute && visibleRoute.coordinates.length >= 2 && (
        <MapRoute
          id="route-halo"
          coordinates={visibleRoute.coordinates}
          color="#8b7dff"
          width={11}
          opacity={0.22}
        />
      )}

      {/* Phase 2 (InProgress/Completed): Main road route + animated vehicle moving to destination */}
      {visibleRoute && visibleRoute.coordinates.length >= 2 && (
        <MapRoute
          id="route-main"
          coordinates={visibleRoute.coordinates}
          color="#5b50f5"
          width={4.5}
          opacity={isAnimatingTrip ? 0.35 : 0.95}
          dashArray={visibleRoute.isRoadRoute ? undefined : [2, 2]}
          progress={tripProgress}
        >
          {tripProgress !== undefined && (
            <RouteProgress color="#5b50f5" width={5} opacity={1} />
          )}

          {visibleRoute.isRoadRoute && !isAnimatingTrip && (
            <RouteMarker at={0.5}>
              <MarkerContent>
                <div className="enter-surface flex items-center gap-1.5 rounded-full bg-white/95 py-1 ps-2.5 pe-1.5 text-xs font-semibold text-zinc-900 shadow-md ring-1 ring-zinc-950/10">
                  <span className="tabular-nums">{visibleRoute.durationMin} min</span>
                  <span className="rounded-full bg-zinc-950 px-2 py-0.5 text-[10px] font-semibold text-white">
                    {serviceBadgeLabel}
                  </span>
                </div>
              </MarkerContent>
            </RouteMarker>
          )}

          {(isInProgress || isCompleted) && isApproachFinished && (
            <RouteMarker at="progress">
              <MarkerContent>
                <div className="flex flex-col items-center">
                  <div className="mb-1.5 whitespace-nowrap rounded-full bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold text-zinc-900 shadow-md ring-1 ring-zinc-950/10">
                    {hasReachedDestination ? "Arrived" : "On the way"}
                  </div>
                  <div className="relative flex items-center justify-center">
                    {isAnimatingTrip && (
                      <span className="radar-ring pointer-events-none absolute h-12 w-12 rounded-full bg-indigo-500/30" />
                    )}
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#5b50f5] text-white shadow-lg ring-2 ring-white">
                      <ActiveVehicleIcon size={18} strokeWidth={2} absoluteStrokeWidth />
                    </div>
                  </div>
                </div>
              </MarkerContent>
            </RouteMarker>
          )}
        </MapRoute>
      )}
    </>
  );
});
