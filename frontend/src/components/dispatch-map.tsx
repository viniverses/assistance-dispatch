"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Car, Clock, Navigation, Radio, Truck } from "lucide-react";
import {
  Map,
  MapControls,
  MapMarker,
  MapRoute,
  MarkerContent,
  MarkerPopup,
  MarkerTooltip,
  RouteMarker,
  RouteProgress,
  useMap,
} from "@/components/ui/map";
import type { SelectedAddress } from "@/lib/address-search";
import {
  dispatchApi,
  type AssistanceRequestDto,
  type AssistanceRequestStatus,
  type ProviderDto,
  type ServiceType,
} from "@/lib/api";

interface DispatchMapProps {
  origin: SelectedAddress | null;
  destination: SelectedAddress | null;
  providers: ProviderDto[];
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

const DEFAULT_MAP_CENTER: [number, number] = [-46.645, -23.56];
const DEFAULT_MAP_ZOOM = 12.8;
const DEFAULT_MAP_PITCH = 28;
const DEFAULT_MAP_BEARING = 0;

interface RouteGeometry {
  coordinates: [number, number][];
  distanceKm: number;
  durationMin: number;
  isRoadRoute: boolean;
}

async function fetchRoadRoute(
  from: [number, number],
  to: [number, number],
  signal: AbortSignal,
): Promise<RouteGeometry> {
  const fallback: RouteGeometry = {
    coordinates: [from, to],
    distanceKm: 0,
    durationMin: 0,
    isRoadRoute: false,
  };

  const timeoutController = new AbortController();
  const onParentAbort = () => timeoutController.abort();
  signal.addEventListener("abort", onParentAbort, { once: true });
  const timeoutId = window.setTimeout(() => timeoutController.abort(), 3500);

  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from[0]},${from[1]};${to[0]},${to[1]}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: timeoutController.signal });
    if (!res.ok) return fallback;

    const data = await res.json();
    const firstRoute = data?.routes?.[0];
    if (firstRoute?.geometry?.coordinates?.length > 1) {
      return {
        coordinates: firstRoute.geometry.coordinates as [number, number][],
        distanceKm: firstRoute.distance / 1000,
        durationMin: Math.max(1, Math.round(firstRoute.duration / 60)),
        isRoadRoute: true,
      };
    }
  } catch {
    // fallback to straight line
  } finally {
    window.clearTimeout(timeoutId);
    signal.removeEventListener("abort", onParentAbort);
  }

  return fallback;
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

      // Smoothly finish the remaining stretch at the same cruising speed (no sudden speedup)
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
      // Gentle ease-out so vehicle speed stays natural all the way to arrival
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

function BoundsSync({
  points,
  leftInsetPx,
}: {
  points: [number, number][];
  leftInsetPx: number;
}) {
  const { map, isLoaded } = useMap();

  useEffect(() => {
    if (!map || !isLoaded || points.length === 0) return;

    const isDesktop = typeof window !== "undefined" && window.innerWidth >= 1024;
    const viewportWidth = typeof window !== "undefined" ? window.innerWidth : 1440;
    const leftPad = isDesktop
      ? Math.min(leftInsetPx, Math.round(viewportWidth * 0.5))
      : 48;

    if (points.length === 1) {
      map.flyTo({
        center: points[0],
        zoom: 14,
        pitch: 28,
        padding: { top: 96, right: 96, bottom: 110, left: leftPad },
        duration: 550,
      });
      return;
    }

    let minLng = points[0][0];
    let maxLng = points[0][0];
    let minLat = points[0][1];
    let maxLat = points[0][1];

    for (const [lng, lat] of points) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }

    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      {
        padding: { top: 96, right: 96, bottom: 110, left: leftPad },
        maxZoom: 14.5,
        pitch: 28,
        duration: 600,
      },
    );
  }, [map, isLoaded, points, leftInsetPx]);

  return null;
}

function FocusSync({
  focusPoint,
  leftInsetPx,
}: {
  focusPoint?: { lngLat: [number, number]; nonce: number } | null;
  leftInsetPx: number;
}) {
  const { map, isLoaded } = useMap();

  useEffect(() => {
    if (!map || !isLoaded || !focusPoint) return;

    const isDesktop = typeof window !== "undefined" && window.innerWidth >= 1024;
    const viewportWidth = typeof window !== "undefined" ? window.innerWidth : 1440;
    const leftPad = isDesktop
      ? Math.min(leftInsetPx, Math.round(viewportWidth * 0.5))
      : 48;

    map.flyTo({
      center: focusPoint.lngLat,
      zoom: 15,
      pitch: 32,
      padding: { top: 96, right: 96, bottom: 110, left: leftPad },
      duration: 600,
    });
  }, [map, isLoaded, focusPoint, leftInsetPx]);

  return null;
}

function ResetSync({ resetNonce }: { resetNonce: number }) {
  const { map, isLoaded } = useMap();

  useEffect(() => {
    if (!map || !isLoaded || resetNonce === 0) return;

    map.flyTo({
      center: DEFAULT_MAP_CENTER,
      zoom: DEFAULT_MAP_ZOOM,
      pitch: DEFAULT_MAP_PITCH,
      bearing: DEFAULT_MAP_BEARING,
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
      duration: 600,
    });
  }, [map, isLoaded, resetNonce]);

  return null;
}

const ProviderMarkers = memo(function ProviderMarkers({
  providers,
  assignedProviderId,
  hideStaticAssignedMarker,
}: {
  providers: (ProviderDto & { lastLatitude: number; lastLongitude: number })[];
  assignedProviderId: string | null;
  hideStaticAssignedMarker: boolean;
}) {
  return (
    <>
      {providers.map((provider) => {
        const isAssigned = assignedProviderId === provider.id;
        if (isAssigned && hideStaticAssignedMarker) return null;

        const isTaxiOnly =
          provider.supportedServices.length === 1 &&
          provider.supportedServices[0] === "Taxi";
        const Icon = isTaxiOnly ? Car : Truck;

        return (
          <MapMarker
            key={provider.id}
            longitude={provider.lastLongitude}
            latitude={provider.lastLatitude}
          >
            <MarkerContent>
              <div className="relative flex items-center justify-center">
                {isAssigned && (
                  <span className="radar-ring pointer-events-none absolute h-12 w-12 rounded-full bg-indigo-500/35" />
                )}
                <div
                  className={`btn-press flex h-10 w-10 items-center justify-center rounded-2xl transition-transform ${
                    isAssigned
                      ? "bg-zinc-950 text-white shadow-lg ring-2 ring-white"
                      : "bg-white text-zinc-900 shadow-md ring-1 ring-zinc-950/10 hover:scale-105"
                  }`}
                >
                  <Icon size={17} strokeWidth={2} absoluteStrokeWidth />
                </div>
              </div>
            </MarkerContent>
            <MarkerPopup closeButton className="w-64 p-3.5">
              <p className="text-sm font-semibold text-foreground">{provider.name}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {provider.supportedServices.join(" · ")}
              </p>
              <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  {provider.activeRequestId ? "On active job" : "Available"}
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {provider.id.slice(0, 8)}
                </span>
              </div>
            </MarkerPopup>
          </MapMarker>
        );
      })}
    </>
  );
});

export function DispatchMap({
  origin,
  destination,
  providers,
  selectedServiceType,
  activeRequest,
  isLiveTracking = false,
  onVisualStatusChange,
  leftInsetPx = 110,
  focusPoint = null,
  resetNonce = 0,
}: DispatchMapProps) {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const [route, setRoute] = useState<RouteGeometry | null>(null);
  const [approachState, setApproachState] = useState<{
    key: string;
    geometry: RouteGeometry;
  } | null>(null);
  const [fetchedAssignedProvider, setFetchedAssignedProvider] = useState<ProviderDto | null>(null);
  const [originHoldReadyKey, setOriginHoldReadyKey] = useState<string | null>(null);
  const originArrivedAtRef = useRef<{ key: string; at: number } | null>(null);
  const [completionReadyId, setCompletionReadyId] = useState<string | null>(null);
  const arrivedAtRef = useRef<{ requestId: string; at: number } | null>(null);

  const isSearching = activeRequest?.status === "Searching";
  const isAccepted = activeRequest?.status === "Accepted";
  const isInProgress = activeRequest?.status === "InProgress";
  const isCompleted = activeRequest?.status === "Completed";
  const assignedProviderId = activeRequest?.acceptedProviderId ?? null;

  const providersWithLocation = useMemo(
    () =>
      providers.filter(
        (p): p is ProviderDto & { lastLatitude: number; lastLongitude: number } =>
          typeof p.lastLatitude === "number" && typeof p.lastLongitude === "number",
      ),
    [providers],
  );

  const providerFromList = useMemo(
    () =>
      assignedProviderId
        ? providersWithLocation.find((p) => p.id === assignedProviderId) ?? null
        : null,
    [assignedProviderId, providersWithLocation],
  );

  useEffect(() => {
    if (!assignedProviderId || providerFromList) {
      return;
    }

    let cancelled = false;
    dispatchApi
      .getProvider(assignedProviderId)
      .then((data) => {
        if (!cancelled) setFetchedAssignedProvider(data);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [assignedProviderId, providerFromList]);

  const assignedProvider = useMemo(() => {
    if (providerFromList) return providerFromList;
    if (
      fetchedAssignedProvider &&
      fetchedAssignedProvider.id === assignedProviderId &&
      typeof fetchedAssignedProvider.lastLatitude === "number" &&
      typeof fetchedAssignedProvider.lastLongitude === "number"
    ) {
      return fetchedAssignedProvider as ProviderDto & {
        lastLatitude: number;
        lastLongitude: number;
      };
    }
    return null;
  }, [providerFromList, fetchedAssignedProvider, assignedProviderId]);

  const assignedProviderCoordsRef = useRef<[number, number] | null>(null);
  useEffect(() => {
    assignedProviderCoordsRef.current = assignedProvider
      ? [assignedProvider.lastLongitude, assignedProvider.lastLatitude]
      : null;
  }, [assignedProvider]);

  const originLng = origin?.longitude ?? null;
  const originLat = origin?.latitude ?? null;
  const destLng = destination?.longitude ?? null;
  const destLat = destination?.latitude ?? null;

  // 1. Fetch Origin -> Destination road route
  useEffect(() => {
    if (originLng === null || originLat === null || destLng === null || destLat === null) {
      return;
    }

    const controller = new AbortController();
    fetchRoadRoute(
      [originLng, originLat],
      [destLng, destLat],
      controller.signal,
    ).then((result) => {
      if (!controller.signal.aborted) setRoute(result);
    });

    return () => controller.abort();
  }, [originLng, originLat, destLng, destLat]);

  const activeRequestId = activeRequest?.id ?? null;
  const approachOriginLng = activeRequest?.originLongitude ?? originLng;
  const approachOriginLat = activeRequest?.originLatitude ?? originLat;
  const hasAssignedProviderCoords = assignedProvider !== null;
  const approachRouteKey =
    activeRequestId && assignedProviderId
      ? `${activeRequestId}:${assignedProviderId}`
      : null;
  const fetchApproachKey = isAccepted ? approachRouteKey : null;

  // 2. Fetch Assigned Provider -> Origin road route once per (request, provider) when Accepted
  useEffect(() => {
    if (
      !fetchApproachKey ||
      !hasAssignedProviderCoords ||
      approachOriginLng === null ||
      approachOriginLat === null
    ) {
      return;
    }

    const startCoords = assignedProviderCoordsRef.current;
    if (!startCoords) return;

    const controller = new AbortController();
    fetchRoadRoute(
      startCoords,
      [approachOriginLng, approachOriginLat],
      controller.signal,
    ).then((result) => {
      if (!controller.signal.aborted) {
        setApproachState({ key: fetchApproachKey, geometry: result });
      }
    });

    return () => controller.abort();
  }, [
    fetchApproachKey,
    hasAssignedProviderCoords,
    approachOriginLng,
    approachOriginLat,
  ]);

  const visibleRoute = origin && destination ? route : null;
  const hasMainRoute = Boolean(visibleRoute && visibleRoute.coordinates.length >= 2);
  const hasTrackedApproach = Boolean(
    approachRouteKey &&
      (isAccepted || isInProgress || isCompleted) &&
      approachState?.key === approachRouteKey &&
      approachState.geometry.coordinates.length >= 2,
  );

  // Smooth 60fps progress along the street polylines (Phase 1 hands off seamlessly to Phase 2)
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
  const visibleApproachRoute =
    hasTrackedApproach && (isAccepted || !isApproachFinished) && approachState
      ? approachState.geometry
      : null;

  const rawTripProgress = useAnimatedProgress({
    active: isInProgress && isApproachFinished && hasMainRoute,
    completed: isCompleted && isApproachFinished && hasMainRoute,
    durationMs: 12000,
    reducedMotion: shouldReduceMotion,
    resetKey: activeRequestId,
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
    if (!activeRequestId || !isLiveTracking) {
      return;
    }

    if (!hasReachedDestination) {
      if (arrivedAtRef.current?.requestId === activeRequestId) {
        arrivedAtRef.current = null;
      }
      return;
    }

    if (arrivedAtRef.current?.requestId !== activeRequestId) {
      arrivedAtRef.current = { requestId: activeRequestId, at: performance.now() };
    }

    if (!isCompleted) {
      return;
    }

    const elapsedMs = performance.now() - arrivedAtRef.current.at;
    const remainingHoldMs = Math.max(0, 3000 - elapsedMs);
    const timerId = window.setTimeout(() => {
      setCompletionReadyId(activeRequestId);
    }, remainingHoldMs);

    return () => window.clearTimeout(timerId);
  }, [activeRequestId, isLiveTracking, isCompleted, hasReachedDestination]);

  const isCompletionRevealed =
    isCompleted &&
    isApproachFinished &&
    (!isLiveTracking || (hasReachedDestination && completionReadyId === activeRequestId));

  const isAnimatingTrip =
    isApproachFinished && (isInProgress || isCompleted) && !hasReachedDestination;
  const isWaitingAtDestination =
    hasReachedDestination && (isInProgress || (isCompleted && !isCompletionRevealed));

  const effectiveBannerStatus: AssistanceRequestStatus | undefined =
    (isInProgress || isCompleted) && !isApproachFinished
      ? "Accepted"
      : isCompleted && !isCompletionRevealed
        ? "InProgress"
        : activeRequest?.status;

  useEffect(() => {
    if (!onVisualStatusChange) return;
    if (!activeRequestId || !effectiveBannerStatus) {
      onVisualStatusChange(null);
      return;
    }
    onVisualStatusChange({
      requestId: activeRequestId,
      status: effectiveBannerStatus,
    });
  }, [onVisualStatusChange, activeRequestId, effectiveBannerStatus]);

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

  const statusBanner = useMemo(() => {
    if (!effectiveBannerStatus) return null;
    switch (effectiveBannerStatus) {
      case "Searching":
        return {
          title: "Looking for a provider nearby...",
          subtitle: "Expanding dispatch radius (5 → 10 → 15 → 20 km)",
          tone: "searching" as const,
        };
      case "Accepted":
        return isWaitingAtOrigin
          ? {
              title: "Provider arrived at pick-up",
              subtitle: "Preparing to start assistance...",
              tone: "active" as const,
            }
          : {
              title: "Your provider is on the way",
              subtitle: visibleApproachRoute?.isRoadRoute
                ? `Heading to pick-up (~${visibleApproachRoute.durationMin} min)`
                : "Assigned and heading to your location",
              tone: "active" as const,
            };
      case "InProgress":
        return isWaitingAtDestination
          ? {
              title: "Arrived at destination",
              subtitle: "Finalizing assistance...",
              tone: "active" as const,
            }
          : {
              title: "Service in progress",
              subtitle: "Moving along route to destination",
              tone: "active" as const,
            };
      case "Completed":
        return {
          title: "Assistance completed",
          subtitle: "Final fare has been calculated",
          tone: "done" as const,
        };
      case "NoProviderFound":
        return {
          title: "No provider accepted in range",
          subtitle: "Operators have been alerted to reopen search",
          tone: "warn" as const,
        };
      default:
        return null;
    }
  }, [effectiveBannerStatus, visibleApproachRoute, isWaitingAtOrigin, isWaitingAtDestination]);

  const activeServiceType = activeRequest?.serviceType ?? selectedServiceType;
  const ActiveVehicleIcon = activeServiceType === "Taxi" ? Car : Truck;
  const serviceBadgeLabel =
    activeServiceType === "TowTruck"
      ? "Tow"
      : activeServiceType === "Flatbed"
        ? "Flatbed"
        : "Taxi";

  const hideStaticAssignedMarker =
    Boolean(visibleApproachRoute) ||
    ((isInProgress || isCompleted) && isApproachFinished && Boolean(visibleRoute));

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

        {/* Phase 1 (Accepted): Provider driving along real streets to pick-up origin */}
        {visibleApproachRoute && visibleApproachRoute.coordinates.length >= 2 && (
          <MapRoute
            id="provider-approach"
            coordinates={visibleApproachRoute.coordinates}
            color="#d4d4d8"
            width={4}
            opacity={0.9}
            dashArray={visibleApproachRoute.isRoadRoute ? undefined : [2, 2]}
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

        {/* Live Online Providers (memoized so 60fps route animations don't re-render markers) */}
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
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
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
              <Clock size={13} strokeWidth={2} absoluteStrokeWidth />
              ~{visibleRoute.durationMin} min
            </span>
          </div>
        )}
      </div>

      {/* Bottom floating iridescent status sheet */}
      <AnimatePresence mode="wait">
        {statusBanner && (
          <motion.div
            key={`${effectiveBannerStatus}-${isWaitingAtOrigin ? "origin" : isWaitingAtDestination ? "dest" : "moving"}`}
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.97 }}
            transition={{ type: "spring", duration: 0.42, bounce: 0.14 }}
            className={`surface-floating aurora-panel fixed right-4 bottom-12 z-20 w-full max-w-sm rounded-2xl px-5 py-4 ${
              statusBanner.tone === "searching" ? "aurora-searching" : ""
            }`}
          >
            <div className="relative z-10 flex items-center gap-3.5">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  statusBanner.tone === "searching"
                    ? "bg-[#5b50f5] text-white"
                    : statusBanner.tone === "done"
                      ? "bg-emerald-600 text-white"
                      : statusBanner.tone === "warn"
                        ? "bg-rose-600 text-white"
                        : "bg-zinc-950 text-white"
                }`}
              >
                <Radio size={18} strokeWidth={2} absoluteStrokeWidth />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold tracking-tight text-zinc-950">
                  {statusBanner.title}
                </p>
                <p className="mt-0.5 text-xs text-zinc-500">{statusBanner.subtitle}</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
