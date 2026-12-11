"use client";

import { memo, useEffect } from "react";
import { Car, Truck } from "lucide-react";

import { type AssistanceRequestStatus, SERVICE_LABELS, type ServiceType } from "@dispatch/api";
import { useSyncedRouteProgress } from "@dispatch/hooks";
import {
  MapRoute,
  MarkerContent,
  type RouteGeometry,
  RouteMarker,
  RouteProgress,
} from "@dispatch/ui";

export interface AnimationPhaseReport {
  hasReachedOrigin: boolean;
  isApproachFinished: boolean;
  isWaitingAtOrigin: boolean;
  isWaitingAtDestination: boolean;
  isCompletionRevealed: boolean;
  effectiveBannerStatus: AssistanceRequestStatus | undefined;
}

/**
 * Isolated animated route layer so 60fps requestAnimationFrame updates do not
 * re-render DispatchMap, static markers, camera sync, or HUD pills.
 */
export const AnimatedDispatchRoutes = memo(function AnimatedDispatchRoutes({
  activeRequestId,
  activeStatus,
  activeServiceType,
  acceptedAt,
  startedAt,
  estimatedArrivalMinutes,
  estimatedArrivalAt,
  isProviderArrivedAtOrigin = false,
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
  acceptedAt?: string | null;
  startedAt?: string | null;
  estimatedArrivalMinutes?: number | null;
  estimatedArrivalAt?: string | null;
  isProviderArrivedAtOrigin?: boolean;
  isLiveTracking: boolean;
  shouldReduceMotion: boolean;
  visibleRoute: RouteGeometry | null;
  approachRouteKey: string | null;
  approachGeometry: RouteGeometry | null;
  onPhaseChange: (report: AnimationPhaseReport) => void;
}) {
  const isAccepted = activeStatus === "Accepted";
  const isInProgress = activeStatus === "InProgress";
  const isCompleted = activeStatus === "Completed";
  const hasMainRoute = Boolean(visibleRoute && visibleRoute.coordinates.length >= 2);
  const hasApproachRoute = Boolean(
    approachRouteKey && approachGeometry && approachGeometry.coordinates.length >= 2,
  );

  const {
    approachProgress,
    tripProgress,
    hasReachedOrigin,
    hasReachedDestination,
    showApproachLayer,
    isAnimatingTrip,
    remainingEtaText,
  } = useSyncedRouteProgress({
    requestId: activeRequestId,
    status: activeStatus,
    acceptedAt,
    startedAt,
    estimatedArrivalMinutes,
    estimatedArrivalAt,
    isArrivedAtOrigin: isProviderArrivedAtOrigin,
    hasApproachRoute,
    hasServiceRoute: hasMainRoute,
    approachRouteKey,
    shouldReduceMotion,
  });

  const isApproachFinished = !isAccepted;
  const isWaitingAtOrigin = isAccepted && hasReachedOrigin;
  const isCompletionRevealed = isCompleted && (!isLiveTracking || hasReachedDestination);
  const isWaitingAtDestination =
    hasReachedDestination && (isInProgress || (isCompleted && !isCompletionRevealed));

  const effectiveBannerStatus: AssistanceRequestStatus | undefined =
    isCompleted && !isCompletionRevealed ? "InProgress" : activeStatus;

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
                <div className="mb-1.5 whitespace-nowrap rounded-full bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold tabular-nums text-zinc-900 shadow-md ring-1 ring-zinc-950/10">
                  {hasReachedOrigin
                    ? "At pick-up"
                    : remainingEtaText
                      ? `Arriving · ${remainingEtaText}`
                      : "Arriving"}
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
          {tripProgress !== undefined && <RouteProgress color="#5b50f5" width={5} opacity={1} />}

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

          {(isInProgress || isCompleted) && (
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
