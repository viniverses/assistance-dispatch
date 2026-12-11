"use client";

import { memo } from "react";
import { Car, Truck } from "lucide-react";

import type { AssistanceRequestDto } from "@dispatch/api";
import { useSyncedRouteProgress } from "@dispatch/hooks";
import {
  MapRoute,
  MarkerContent,
  type RouteGeometry,
  RouteMarker,
  RouteProgress,
} from "@dispatch/ui";

interface AnimatedProviderRoutesProps {
  activeJob: AssistanceRequestDto | null;
  isArrivedOnSite: boolean;
  isPreviewingOffer: boolean;
  isTaxiOnly: boolean;
  shouldReduceMotion: boolean;
  approachRouteKey: string | null;
  visibleApproach: RouteGeometry | null;
  visibleService: RouteGeometry | null;
}

/**
 * Isolated animated route layer so 60fps requestAnimationFrame updates do not
 * re-render ProviderMap, static markers, camera sync, or HUD pills.
 */
export const AnimatedProviderRoutes = memo(function AnimatedProviderRoutes({
  activeJob,
  isArrivedOnSite,
  isPreviewingOffer,
  isTaxiOnly,
  shouldReduceMotion,
  approachRouteKey,
  visibleApproach,
  visibleService,
}: AnimatedProviderRoutesProps) {
  const isAccepted = activeJob?.status === "Accepted";
  const isInProgress = activeJob?.status === "InProgress";
  const hasApproachRoute = Boolean(visibleApproach && visibleApproach.coordinates.length >= 2);
  const hasServiceRoute = Boolean(visibleService && visibleService.coordinates.length >= 2);

  const {
    approachProgress,
    tripProgress,
    hasReachedOrigin,
    hasReachedDestination,
    isAnimatingTrip,
    remainingEtaText,
  } = useSyncedRouteProgress({
    requestId: activeJob?.id ?? null,
    status: activeJob?.status,
    acceptedAt: activeJob?.acceptedAt,
    startedAt: activeJob?.startedAt,
    estimatedArrivalMinutes: activeJob?.estimatedArrivalMinutes,
    estimatedArrivalAt: activeJob?.estimatedArrivalAt,
    isArrivedAtOrigin: isArrivedOnSite,
    hasApproachRoute,
    hasServiceRoute,
    approachRouteKey,
    shouldReduceMotion,
  });

  const VehicleIcon = activeJob
    ? activeJob.serviceType === "Taxi"
      ? Car
      : Truck
    : isTaxiOnly
      ? Car
      : Truck;

  return (
    <>
      {/* Provider -> Pick-up approach route */}
      {hasApproachRoute &&
        visibleApproach &&
        (isAccepted ? (
          <MapRoute
            id="provider-approach-route"
            coordinates={visibleApproach.coordinates}
            color="#d4d4d8"
            width={4}
            opacity={0.9}
            dashArray={visibleApproach.isRoadRoute ? undefined : [2, 2]}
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
                      <span className="radar-ring pointer-events-none absolute h-14 w-14 rounded-full bg-indigo-500/35" />
                    )}
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-zinc-950 text-white shadow-lg ring-2 ring-white">
                      <VehicleIcon size={18} strokeWidth={2} absoluteStrokeWidth />
                    </div>
                  </div>
                </div>
              </MarkerContent>
            </RouteMarker>
          </MapRoute>
        ) : (
          <MapRoute
            id="provider-approach-route"
            coordinates={visibleApproach.coordinates}
            color="#5b50f5"
            width={4}
            opacity={0.9}
            dashArray={isPreviewingOffer ? [2, 2] : undefined}
          />
        ))}

      {/* Pick-up -> Drop-off service route */}
      {hasServiceRoute &&
        visibleService &&
        (isInProgress ? (
          <MapRoute
            id="provider-service-route"
            coordinates={visibleService.coordinates}
            color="#5b50f5"
            width={4.5}
            opacity={isAnimatingTrip ? 0.35 : 0.95}
            dashArray={visibleService.isRoadRoute ? undefined : [2, 2]}
            progress={tripProgress}
          >
            <RouteProgress color="#5b50f5" width={5} opacity={1} />
            <RouteMarker at="progress">
              <MarkerContent>
                <div className="flex flex-col items-center">
                  <div className="mb-1.5 whitespace-nowrap rounded-full bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold text-zinc-900 shadow-md ring-1 ring-zinc-950/10">
                    {hasReachedDestination ? "Arrived" : "On the way"}
                  </div>
                  <div className="relative flex items-center justify-center">
                    {isAnimatingTrip && (
                      <span className="radar-ring pointer-events-none absolute h-14 w-14 rounded-full bg-indigo-500/35" />
                    )}
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#5b50f5] text-white shadow-lg ring-2 ring-white">
                      <VehicleIcon size={18} strokeWidth={2} absoluteStrokeWidth />
                    </div>
                  </div>
                </div>
              </MarkerContent>
            </RouteMarker>
          </MapRoute>
        ) : (
          <MapRoute
            id="provider-service-route"
            coordinates={visibleService.coordinates}
            color="#111114"
            width={4}
            opacity={0.45}
          />
        ))}
    </>
  );
});
