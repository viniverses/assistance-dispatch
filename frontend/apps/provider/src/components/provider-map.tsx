"use client";

import { useEffect, useMemo, useState } from "react";
import { Car, Clock, Navigation, Satellite, Truck } from "lucide-react";
import { useReducedMotion } from "motion/react";

import type { AssistanceRequestDto, ProviderDto } from "@dispatch/api";
import {
  BoundsSync,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_PITCH,
  DEFAULT_MAP_ZOOM,
  fetchRoadRoute,
  FocusSync,
  formatRequestDestination,
  formatRequestOrigin,
  Map,
  MapControls,
  MapMarker,
  MarkerContent,
  MarkerTooltip,
  ResetSync,
  type RouteGeometry,
  type SelectedAddress,
} from "@dispatch/ui";

import type { CompletedJobReceipt, PendingOffer } from "@/lib/use-provider-dispatch";

import { AnimatedProviderRoutes } from "./animated-provider-routes";
import { ProviderStatusBanner } from "./provider-status-banner";

interface ProviderMapProps {
  provider: ProviderDto | null;
  providerLocation: SelectedAddress;
  onDragLocation: (lat: number, lng: number) => void;
  gpsAgeSeconds: number | null;
  gpsIsFresh: boolean;
  activeJob: AssistanceRequestDto | null;
  isArrivedOnSite: boolean;
  previewedOffer: PendingOffer | null;
  completedReceipt: CompletedJobReceipt | null;
  leftInsetPx?: number;
  focusPoint?: { lngLat: [number, number]; nonce: number } | null;
  resetNonce?: number;
  onApproachRouteDurationChange?: (minutes: number | null) => void;
  onServiceRouteDistanceChange?: (km: number | null) => void;
}

export function ProviderMap({
  provider,
  providerLocation,
  onDragLocation,
  gpsAgeSeconds,
  gpsIsFresh,
  activeJob,
  isArrivedOnSite,
  previewedOffer,
  completedReceipt,
  leftInsetPx = 560,
  focusPoint = null,
  resetNonce = 0,
  onApproachRouteDurationChange,
  onServiceRouteDistanceChange,
}: ProviderMapProps) {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const [approachState, setApproachState] = useState<{
    key: string;
    geometry: RouteGeometry;
  } | null>(null);
  const [serviceState, setServiceState] = useState<{
    key: string;
    geometry: RouteGeometry;
  } | null>(null);

  const displayedRequest = activeJob ?? previewedOffer?.request ?? null;

  const originLat = displayedRequest?.originLatitude ?? null;
  const originLng = displayedRequest?.originLongitude ?? null;
  const originLabel = displayedRequest ? formatRequestOrigin(displayedRequest) : null;

  const originPoint = useMemo(() => {
    if (originLat === null || originLng === null || originLabel === null) return null;
    return {
      latitude: originLat,
      longitude: originLng,
      label: originLabel,
    };
  }, [originLat, originLng, originLabel]);

  const destLat = displayedRequest?.destinationLatitude ?? null;
  const destLng = displayedRequest?.destinationLongitude ?? null;
  const destLabel = displayedRequest ? formatRequestDestination(displayedRequest) : null;

  const destinationPoint = useMemo(() => {
    if (destLat === null || destLng === null || destLabel === null) return null;
    return {
      latitude: destLat,
      longitude: destLng,
      label: destLabel,
    };
  }, [destLat, destLng, destLabel]);

  // 1. Fetch Provider -> Pick-up approach route
  // Lock key per (job, acceptance) once accepted so GPS updates (e.g. Arrived) don't wipe the animated route.
  // Use the persisted provider coordinates when accepted so client and provider fetch the exact same OSRM geometry.
  const approachStartLng =
    activeJob?.status === "Accepted" && typeof provider?.lastLongitude === "number"
      ? provider.lastLongitude
      : providerLocation.longitude;
  const approachStartLat =
    activeJob?.status === "Accepted" && typeof provider?.lastLatitude === "number"
      ? provider.lastLatitude
      : providerLocation.latitude;

  const approachKey =
    originPoint && activeJob?.status === "Accepted"
      ? `job:${activeJob.id}:${activeJob.acceptedAt ?? ""}`
      : originPoint && !activeJob
        ? `preview:${providerLocation.longitude.toFixed(5)},${providerLocation.latitude.toFixed(5)}->${originPoint.longitude.toFixed(5)},${originPoint.latitude.toFixed(5)}`
        : null;

  const shouldFetchApproach = Boolean(approachKey) && approachState?.key !== approachKey;

  useEffect(() => {
    if (!approachKey || !originPoint) {
      onApproachRouteDurationChange?.(null);
      return;
    }
    if (!shouldFetchApproach) {
      return;
    }
    const controller = new AbortController();
    fetchRoadRoute(
      [approachStartLng, approachStartLat],
      [originPoint.longitude, originPoint.latitude],
      controller.signal,
    ).then((geometry) => {
      if (!controller.signal.aborted) {
        setApproachState({ key: approachKey, geometry });
        onApproachRouteDurationChange?.(geometry.isRoadRoute ? geometry.durationMin : null);
      }
    });
    return () => controller.abort();
  }, [
    approachKey,
    shouldFetchApproach,
    approachStartLng,
    approachStartLat,
    originPoint,
    onApproachRouteDurationChange,
  ]);

  // 2. Fetch Pick-up -> Drop-off service route
  const serviceKey =
    originPoint && destinationPoint
      ? `${originPoint.longitude.toFixed(5)},${originPoint.latitude.toFixed(5)}->${destinationPoint.longitude.toFixed(5)},${destinationPoint.latitude.toFixed(5)}`
      : null;

  useEffect(() => {
    if (!serviceKey || !originPoint || !destinationPoint) {
      onServiceRouteDistanceChange?.(null);
      return;
    }
    const controller = new AbortController();
    fetchRoadRoute(
      [originPoint.longitude, originPoint.latitude],
      [destinationPoint.longitude, destinationPoint.latitude],
      controller.signal,
    ).then((geometry) => {
      if (!controller.signal.aborted) {
        setServiceState({ key: serviceKey, geometry });
        onServiceRouteDistanceChange?.(geometry.isRoadRoute ? geometry.distanceKm : null);
      }
    });
    return () => controller.abort();
  }, [serviceKey, originPoint, destinationPoint, onServiceRouteDistanceChange]);

  const visibleApproach =
    approachKey && approachState?.key === approachKey ? approachState.geometry : null;
  const visibleService =
    serviceKey && serviceState?.key === serviceKey ? serviceState.geometry : null;

  const activeRouteSummary =
    activeJob?.status === "InProgress" ? visibleService : (visibleApproach ?? visibleService);

  const fitPoints = useMemo(() => {
    const pts: [number, number][] = [[providerLocation.longitude, providerLocation.latitude]];
    if (originPoint) pts.push([originPoint.longitude, originPoint.latitude]);
    if (destinationPoint) pts.push([destinationPoint.longitude, destinationPoint.latitude]);
    if (visibleApproach?.coordinates?.length) {
      for (const c of visibleApproach.coordinates) pts.push(c);
    }
    if (visibleService?.coordinates?.length) {
      for (const c of visibleService.coordinates) pts.push(c);
    }
    return pts;
  }, [providerLocation, originPoint, destinationPoint, visibleApproach, visibleService]);

  const isTaxiOnly =
    provider?.supportedServices.length === 1 && provider.supportedServices[0] === "Taxi";
  const ProviderIcon = isTaxiOnly ? Car : Truck;

  const hideStaticProviderMarker =
    (activeJob?.status === "Accepted" &&
      Boolean(visibleApproach && visibleApproach.coordinates.length >= 2)) ||
    (activeJob?.status === "InProgress" &&
      Boolean(visibleService && visibleService.coordinates.length >= 2));

  const statusPill = useMemo(() => {
    if (!provider) {
      return { label: "Not connected", dot: "bg-zinc-400", ping: false };
    }
    if (activeJob) {
      return {
        label: activeJob.status === "InProgress" ? "In Progress" : "On Active Job",
        dot: "bg-indigo-500",
        ping: true,
      };
    }
    if (provider.isAvailable) {
      return { label: "Online · Ready", dot: "bg-emerald-500", ping: true };
    }
    return { label: "Offline", dot: "bg-zinc-400", ping: false };
  }, [provider, activeJob]);

  const gpsPillLabel = useMemo(() => {
    if (!provider) return null;
    if (!provider.isAvailable && !provider.activeRequestId) {
      return { text: "GPS paused", tone: "muted" as const };
    }
    if (gpsAgeSeconds === null) {
      return { text: "GPS syncing...", tone: "warn" as const };
    }
    if (gpsIsFresh) {
      return {
        text: gpsAgeSeconds < 5 ? "GPS live" : `GPS ${gpsAgeSeconds}s ago`,
        tone: "fresh" as const,
      };
    }
    return { text: `GPS stale (${gpsAgeSeconds}s)`, tone: "warn" as const };
  }, [provider, gpsAgeSeconds, gpsIsFresh]);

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

        <AnimatedProviderRoutes
          activeJob={activeJob}
          isArrivedOnSite={isArrivedOnSite}
          isPreviewingOffer={Boolean(previewedOffer && !activeJob)}
          isTaxiOnly={isTaxiOnly}
          shouldReduceMotion={shouldReduceMotion}
          approachRouteKey={approachKey}
          visibleApproach={visibleApproach}
          visibleService={visibleService}
        />

        {/* Pick-up (Origin) Marker */}
        {originPoint && (
          <MapMarker longitude={originPoint.longitude} latitude={originPoint.latitude}>
            <MarkerContent>
              <div className="relative flex items-center justify-center">
                {Boolean(previewedOffer && !activeJob) && (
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
            <MarkerTooltip>Pick-up: {originPoint.label}</MarkerTooltip>
          </MapMarker>
        )}

        {/* Drop-off (Destination) Marker */}
        {destinationPoint && (
          <MapMarker longitude={destinationPoint.longitude} latitude={destinationPoint.latitude}>
            <MarkerContent>
              <div className="relative flex items-center justify-center">
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 shadow-md ring-4 ring-white">
                  <span className="h-2 w-2 rounded-full bg-white" />
                </div>
              </div>
            </MarkerContent>
            <MarkerTooltip>Drop-off: {destinationPoint.label}</MarkerTooltip>
          </MapMarker>
        )}

        {/* Draggable Provider Self Marker (hidden while animated route marker is active) */}
        {!hideStaticProviderMarker && (
          <MapMarker
            longitude={providerLocation.longitude}
            latitude={providerLocation.latitude}
            draggable
            onDragEnd={({ lng, lat }) => onDragLocation(lat, lng)}
          >
            <MarkerContent>
              <div className="relative flex cursor-grab items-center justify-center active:cursor-grabbing">
                {provider?.isAvailable && !activeJob && (
                  <span className="radar-ring pointer-events-none absolute h-14 w-14 rounded-full bg-emerald-500/30" />
                )}
                {activeJob && (
                  <span className="radar-ring pointer-events-none absolute h-14 w-14 rounded-full bg-indigo-500/35" />
                )}
                <div
                  className={`btn-press flex h-11 w-11 items-center justify-center rounded-2xl shadow-lg ring-2 ring-white ${
                    provider?.isAvailable || activeJob
                      ? "bg-zinc-950 text-white"
                      : "bg-white text-zinc-700 ring-zinc-950/15"
                  }`}
                >
                  <ProviderIcon size={18} strokeWidth={2} absoluteStrokeWidth />
                </div>
              </div>
            </MarkerContent>
            <MarkerTooltip>
              {provider ? `${provider.name} · Drag to move GPS` : "Drag to set base location"}
            </MarkerTooltip>
          </MapMarker>
        )}
      </Map>

      {/* Top-right HUD pills (offset left of MapControls, matching client UI) */}
      <div className="pointer-events-none fixed top-4 right-16 z-20 flex flex-wrap items-center justify-end gap-2">
        <div className="surface-floating pointer-events-auto flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-zinc-900">
          <span className="relative flex h-2 w-2">
            {statusPill.ping && (
              <span
                className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 motion-reduce:animate-none ${statusPill.dot}`}
              />
            )}
            <span className={`relative inline-flex h-2 w-2 rounded-full ${statusPill.dot}`} />
          </span>
          <span className="font-semibold">{statusPill.label}</span>
        </div>

        {gpsPillLabel && (
          <div className="surface-floating pointer-events-auto flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium tabular-nums text-zinc-700">
            <Satellite
              size={13}
              strokeWidth={2}
              absoluteStrokeWidth
              className={
                gpsPillLabel.tone === "fresh"
                  ? "text-emerald-600"
                  : gpsPillLabel.tone === "warn"
                    ? "text-amber-600"
                    : "text-zinc-400"
              }
            />
            <span>{gpsPillLabel.text}</span>
          </div>
        )}

        {activeRouteSummary?.isRoadRoute && (
          <div className="surface-floating enter-surface pointer-events-auto flex items-center gap-2.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-zinc-900">
            <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-indigo-600">
              <Navigation size={13} strokeWidth={2} absoluteStrokeWidth />
              {activeRouteSummary.distanceKm.toFixed(1)} km
            </span>
            <span className="h-3 w-px bg-zinc-200" />
            <span className="inline-flex items-center gap-1 tabular-nums text-zinc-600">
              <Clock size={13} strokeWidth={2} absoluteStrokeWidth />~
              {activeRouteSummary.durationMin} min
            </span>
          </div>
        )}
      </div>

      {/* Bottom-right floating iridescent status sheet */}
      <ProviderStatusBanner
        provider={provider}
        activeJob={activeJob}
        isArrivedOnSite={isArrivedOnSite}
        previewedOffer={previewedOffer}
        completedReceipt={completedReceipt}
        approachRoute={visibleApproach}
        shouldReduceMotion={shouldReduceMotion}
      />
    </div>
  );
}
