"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Clock, Navigation } from "lucide-react";
import { useReducedMotion } from "motion/react";

import {
  type AssistanceRequestDto,
  type AssistanceRequestStatus,
  dispatchApi,
  type ProviderDto,
  type ProviderLocationUpdatedEvent,
  type ServiceType,
} from "@dispatch/api";
import { isProviderAtPickup, useResolvedProvider } from "@dispatch/hooks";
import {
  BoundsSync,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_PITCH,
  DEFAULT_MAP_ZOOM,
  fetchRoadRoute,
  FocusSync,
  Map,
  MapControls,
  MapMarker,
  MarkerContent,
  MarkerTooltip,
  ResetSync,
  type RouteGeometry,
  type SelectedAddress,
} from "@dispatch/ui";

import { AnimatedDispatchRoutes, type AnimationPhaseReport } from "./map/animated-dispatch-routes";
import { DispatchStatusBanner } from "./map/dispatch-status-banner";
import { ProviderMarkers, type ProviderWithLocation } from "./map/provider-markers";

interface DispatchMapProps {
  origin: SelectedAddress | null;
  destination: SelectedAddress | null;
  providers: ProviderDto[];
  liveProviderLocation?: ProviderLocationUpdatedEvent | null;
  selectedServiceType: ServiceType;
  activeRequest: AssistanceRequestDto | null;
  isLiveTracking?: boolean;
  onVisualStatusChange?: (
    override: { requestId: string; status: AssistanceRequestStatus } | null,
  ) => void;
  leftInsetPx?: number;
  focusPoint?: { lngLat: [number, number]; nonce: number } | null;
  resetNonce?: number;
}

export function DispatchMap({
  origin,
  destination,
  providers,
  liveProviderLocation = null,
  selectedServiceType,
  activeRequest,
  isLiveTracking = false,
  onVisualStatusChange,
  leftInsetPx = 110,
  focusPoint = null,
  resetNonce = 0,
}: DispatchMapProps) {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const [routeState, setRouteState] = useState<{
    key: string;
    geometry: RouteGeometry;
  } | null>(null);
  const [approachState, setApproachState] = useState<{
    key: string;
    geometry: RouteGeometry;
    providerSnapshot: ProviderDto | null;
  } | null>(null);
  const [phaseReport, setPhaseReport] = useState<AnimationPhaseReport>({
    hasReachedOrigin: false,
    isApproachFinished: true,
    isWaitingAtOrigin: false,
    isWaitingAtDestination: false,
    isCompletionRevealed: false,
    effectiveBannerStatus: activeRequest?.status,
  });

  const handlePhaseChange = useCallback((next: AnimationPhaseReport) => {
    setPhaseReport((prev) =>
      prev.hasReachedOrigin === next.hasReachedOrigin &&
      prev.isApproachFinished === next.isApproachFinished &&
      prev.isWaitingAtOrigin === next.isWaitingAtOrigin &&
      prev.isWaitingAtDestination === next.isWaitingAtDestination &&
      prev.isCompletionRevealed === next.isCompletionRevealed &&
      prev.effectiveBannerStatus === next.effectiveBannerStatus
        ? prev
        : next,
    );
  }, []);

  const isSearching = activeRequest?.status === "Searching";
  const isAccepted = activeRequest?.status === "Accepted";
  const isInProgress = activeRequest?.status === "InProgress";
  const isCompleted = activeRequest?.status === "Completed";
  const assignedProviderId = activeRequest?.acceptedProviderId ?? null;

  const providersWithLocation = useMemo(
    () =>
      providers.filter(
        (p): p is ProviderWithLocation =>
          typeof p.lastLatitude === "number" && typeof p.lastLongitude === "number",
      ),
    [providers],
  );

  const assignedProvider = useResolvedProvider(assignedProviderId, providersWithLocation);

  const originLng = origin?.longitude ?? null;
  const originLat = origin?.latitude ?? null;
  const destLng = destination?.longitude ?? null;
  const destLat = destination?.latitude ?? null;

  const mainRouteKey =
    originLng !== null && originLat !== null && destLng !== null && destLat !== null
      ? `${originLng.toFixed(6)},${originLat.toFixed(6)}->${destLng.toFixed(6)},${destLat.toFixed(6)}`
      : null;

  // 1. Fetch Origin -> Destination road route (keyed by coordinates so stale routes never render)
  useEffect(() => {
    if (
      !mainRouteKey ||
      originLng === null ||
      originLat === null ||
      destLng === null ||
      destLat === null
    ) {
      return;
    }

    const controller = new AbortController();
    fetchRoadRoute([originLng, originLat], [destLng, destLat], controller.signal).then((result) => {
      if (!controller.signal.aborted) {
        setRouteState({ key: mainRouteKey, geometry: result });
      }
    });

    return () => controller.abort();
  }, [mainRouteKey, originLng, originLat, destLng, destLat]);

  const activeRequestId = activeRequest?.id ?? null;
  const approachOriginLng = activeRequest?.originLongitude ?? originLng;
  const approachOriginLat = activeRequest?.originLatitude ?? originLat;
  const assignedProviderLng =
    typeof assignedProvider?.lastLongitude === "number" ? assignedProvider.lastLongitude : null;
  const assignedProviderLat =
    typeof assignedProvider?.lastLatitude === "number" ? assignedProvider.lastLatitude : null;

  // Include acceptedAt in the key so reopened requests re-accepted by the same provider reset cleanly
  const approachRouteKey =
    activeRequestId && assignedProviderId
      ? `${activeRequestId}:${assignedProviderId}:${activeRequest?.acceptedAt ?? ""}`
      : null;

  const shouldFetchApproach =
    Boolean(approachRouteKey) &&
    isAccepted &&
    approachState?.key !== approachRouteKey;

  // 2. Fetch fresh provider location from API + Provider -> Origin road route once per (request, provider, acceptance)
  // Using GET /api/providers/{id} prevents stale 5s polling coordinates from desyncing the route with provider web.
  useEffect(() => {
    if (
      !shouldFetchApproach ||
      !approachRouteKey ||
      !assignedProviderId ||
      approachOriginLng === null ||
      approachOriginLat === null
    ) {
      return;
    }

    const controller = new AbortController();

    const loadApproach = async () => {
      const freshProvider = await dispatchApi
        .getProvider(assignedProviderId, controller.signal)
        .catch(() => null);
      if (controller.signal.aborted) return;

      const startLng =
        typeof freshProvider?.lastLongitude === "number"
          ? freshProvider.lastLongitude
          : assignedProviderLng;
      const startLat =
        typeof freshProvider?.lastLatitude === "number"
          ? freshProvider.lastLatitude
          : assignedProviderLat;

      if (startLng === null || startLat === null) return;

      const geometry = await fetchRoadRoute(
        [startLng, startLat],
        [approachOriginLng, approachOriginLat],
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setApproachState({
          key: approachRouteKey,
          geometry,
          providerSnapshot: freshProvider,
        });
      }
    };

    void loadApproach();

    return () => controller.abort();
  }, [
    shouldFetchApproach,
    approachRouteKey,
    assignedProviderId,
    assignedProviderLng,
    assignedProviderLat,
    approachOriginLng,
    approachOriginLat,
  ]);

  const visibleRoute =
    mainRouteKey && routeState?.key === mainRouteKey ? routeState.geometry : null;

  const approachGeometry =
    approachRouteKey && approachState?.key === approachRouteKey ? approachState.geometry : null;

  const approachProviderSnapshot =
    approachRouteKey && approachState?.key === approachRouteKey
      ? approachState.providerSnapshot
      : null;

  const effectiveLiveLocation =
    liveProviderLocation &&
    liveProviderLocation.requestId === activeRequestId &&
    liveProviderLocation.providerId === assignedProviderId
      ? {
          latitude: liveProviderLocation.latitude,
          longitude: liveProviderLocation.longitude,
          updatedAt: liveProviderLocation.updatedAt,
        }
      : approachProviderSnapshot
        ? {
            latitude: approachProviderSnapshot.lastLatitude,
            longitude: approachProviderSnapshot.lastLongitude,
            updatedAt: approachProviderSnapshot.locationUpdatedAt,
          }
        : assignedProvider
          ? {
              latitude: assignedProvider.lastLatitude,
              longitude: assignedProvider.lastLongitude,
              updatedAt: assignedProvider.locationUpdatedAt,
            }
          : null;

  const isProviderArrivedAtOrigin =
    approachOriginLat !== null && approachOriginLng !== null
      ? isProviderAtPickup({
          status: activeRequest?.status,
          acceptedAt: activeRequest?.acceptedAt,
          originLatitude: approachOriginLat,
          originLongitude: approachOriginLng,
          providerLatitude: effectiveLiveLocation?.latitude,
          providerLongitude: effectiveLiveLocation?.longitude,
          locationUpdatedAt: effectiveLiveLocation?.updatedAt,
        })
      : false;

  const visibleApproachRoute =
    approachGeometry && (isAccepted || !phaseReport.isApproachFinished) ? approachGeometry : null;

  const effectiveBannerStatus = phaseReport.effectiveBannerStatus ?? activeRequest?.status;

  useEffect(() => {
    if (!onVisualStatusChange) return;
    if (
      !activeRequestId ||
      !effectiveBannerStatus ||
      effectiveBannerStatus === activeRequest?.status
    ) {
      onVisualStatusChange(null);
      return;
    }
    onVisualStatusChange({
      requestId: activeRequestId,
      status: effectiveBannerStatus,
    });
  }, [onVisualStatusChange, activeRequestId, activeRequest?.status, effectiveBannerStatus]);

  const fitPoints = useMemo(() => {
    const pts: [number, number][] = [];
    if (origin) pts.push([origin.longitude, origin.latitude]);
    if (destination) pts.push([destination.longitude, destination.latitude]);
    if (visibleRoute?.coordinates?.length) {
      for (const coord of visibleRoute.coordinates) pts.push(coord);
    }
    if (visibleApproachRoute?.coordinates?.length) {
      for (const coord of visibleApproachRoute.coordinates) pts.push(coord);
    }
    return pts;
  }, [origin, destination, visibleRoute, visibleApproachRoute]);

  const activeServiceType = activeRequest?.serviceType ?? selectedServiceType;

  const hideStaticAssignedMarker =
    Boolean(visibleApproachRoute) ||
    ((isInProgress || isCompleted) && phaseReport.isApproachFinished && Boolean(visibleRoute));

  return (
    <div className="fixed inset-0 h-screen w-screen overflow-hidden">
      <Map
        center={DEFAULT_MAP_CENTER}
        zoom={DEFAULT_MAP_ZOOM}
        pitch={DEFAULT_MAP_PITCH}
        theme="light"
      >
        <MapControls position="top-right" showZoom showCompass />
        <BoundsSync points={fitPoints} leftInsetPx={leftInsetPx} />
        <FocusSync focusPoint={focusPoint} leftInsetPx={leftInsetPx} />
        <ResetSync resetNonce={resetNonce} />

        <AnimatedDispatchRoutes
          activeRequestId={activeRequestId}
          activeStatus={activeRequest?.status}
          activeServiceType={activeServiceType}
          acceptedAt={activeRequest?.acceptedAt}
          startedAt={activeRequest?.startedAt}
          estimatedArrivalMinutes={activeRequest?.estimatedArrivalMinutes}
          estimatedArrivalAt={activeRequest?.estimatedArrivalAt}
          isProviderArrivedAtOrigin={isProviderArrivedAtOrigin}
          isLiveTracking={isLiveTracking}
          shouldReduceMotion={shouldReduceMotion}
          visibleRoute={visibleRoute}
          approachRouteKey={approachRouteKey}
          approachGeometry={approachGeometry}
          onPhaseChange={handlePhaseChange}
        />

        {/* Origin Marker with concentric violet radar rings during Searching */}
        {origin && (
          <MapMarker longitude={origin.longitude} latitude={origin.latitude}>
            <MarkerContent>
              <div className="relative flex items-center justify-center">
                {isSearching && (
                  <>
                    <span className="radar-ring pointer-events-none absolute h-16 w-16 rounded-full border-2 border-indigo-500/60 bg-indigo-500/15" />
                    <span className="radar-ring-delayed pointer-events-none absolute h-16 w-16 rounded-full border-2 border-violet-500/50 bg-violet-500/10" />
                  </>
                )}
                <div className="relative flex h-6 w-6 items-center justify-center rounded-full bg-zinc-950 shadow-md ring-4 ring-white">
                  <span className="h-2 w-2 rounded-full bg-indigo-400" />
                </div>
              </div>
            </MarkerContent>
            <MarkerTooltip>{origin.address}</MarkerTooltip>
          </MapMarker>
        )}

        {/* Destination Marker */}
        {destination && (
          <MapMarker longitude={destination.longitude} latitude={destination.latitude}>
            <MarkerContent>
              <div className="relative flex items-center justify-center">
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 shadow-md ring-4 ring-white">
                  <span className="h-2 w-2 rounded-full bg-white" />
                </div>
              </div>
            </MarkerContent>
            <MarkerTooltip>{destination.address}</MarkerTooltip>
          </MapMarker>
        )}

        {/* Live Online Providers */}
        <ProviderMarkers
          providers={providersWithLocation}
          assignedProviderId={assignedProviderId}
          hideStaticAssignedMarker={hideStaticAssignedMarker}
        />
      </Map>

      {/* Top-right HUD pills (offset left of MapControls) */}
      <div className="pointer-events-none fixed top-4 right-16 z-20 flex flex-wrap items-center justify-end gap-2">
        <div className="surface-floating pointer-events-auto flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-zinc-900">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:animate-none" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
          <span className="font-semibold tabular-nums">{providersWithLocation.length}</span>
          <span className="text-zinc-500">
            {providersWithLocation.length === 1 ? "provider live" : "providers live"}
          </span>
        </div>

        {visibleRoute?.isRoadRoute && (
          <div className="surface-floating enter-surface pointer-events-auto flex items-center gap-2.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-zinc-900">
            <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-indigo-600">
              <Navigation size={13} strokeWidth={2} absoluteStrokeWidth />
              {visibleRoute.distanceKm.toFixed(1)} km
            </span>
            <span className="h-3 w-px bg-zinc-200" />
            <span className="inline-flex items-center gap-1 tabular-nums text-zinc-600">
              <Clock size={13} strokeWidth={2} absoluteStrokeWidth />~{visibleRoute.durationMin} min
            </span>
          </div>
        )}
      </div>

      {/* Bottom floating iridescent status sheet */}
      <DispatchStatusBanner
        effectiveStatus={effectiveBannerStatus}
        visibleApproachRoute={visibleApproachRoute}
        estimatedArrivalMinutes={activeRequest?.estimatedArrivalMinutes}
        estimatedArrivalAt={activeRequest?.estimatedArrivalAt}
        isWaitingAtOrigin={phaseReport.isWaitingAtOrigin}
        isWaitingAtDestination={phaseReport.isWaitingAtDestination}
        shouldReduceMotion={shouldReduceMotion}
      />
    </div>
  );
}
