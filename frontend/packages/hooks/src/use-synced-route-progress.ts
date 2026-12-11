"use client";

import { useEffect, useState } from "react";

import { haversineKm } from "@dispatch/ui";

import { useAnimatedProgress } from "./use-animated-progress";

export const DEFAULT_APPROACH_DURATION_MS = 7_000;
export const DEFAULT_TRIP_DURATION_MS = 12_000;
export const ARRIVAL_PROXIMITY_KM = 0.12;

export function getApproachDurationMs(estimatedArrivalMinutes?: number | null): number {
  return estimatedArrivalMinutes && estimatedArrivalMinutes > 0
    ? estimatedArrivalMinutes * 60_000
    : DEFAULT_APPROACH_DURATION_MS;
}

export function isProviderAtPickup({
  status,
  acceptedAt,
  originLatitude,
  originLongitude,
  providerLatitude,
  providerLongitude,
  locationUpdatedAt,
}: {
  status: string | undefined;
  acceptedAt?: string | null;
  originLatitude: number;
  originLongitude: number;
  providerLatitude?: number | null;
  providerLongitude?: number | null;
  locationUpdatedAt?: string | null;
}): boolean {
  if (
    status !== "Accepted" ||
    !acceptedAt ||
    typeof providerLatitude !== "number" ||
    typeof providerLongitude !== "number" ||
    !locationUpdatedAt
  ) {
    return false;
  }

  const acceptedMs = Date.parse(acceptedAt);
  const updatedMs = Date.parse(locationUpdatedAt);
  if (!Number.isFinite(acceptedMs) || !Number.isFinite(updatedMs) || updatedMs < acceptedMs) {
    return false;
  }

  return (
    haversineKm(providerLatitude, providerLongitude, originLatitude, originLongitude) <=
    ARRIVAL_PROXIMITY_KM
  );
}

export function formatRemainingEta(
  estimatedArrivalAt: string | null | undefined,
  estimatedArrivalMinutes: number | null | undefined,
  nowMs: number | null,
): string | null {
  if (!estimatedArrivalAt || nowMs === null) {
    return estimatedArrivalMinutes ? `${estimatedArrivalMinutes} min` : null;
  }
  const remainingSec = Math.max(0, Math.ceil((Date.parse(estimatedArrivalAt) - nowMs) / 1000));
  if (remainingSec <= 0) return "now";
  if (remainingSec < 60) return "<1 min";
  return `${Math.ceil(remainingSec / 60)} min`;
}

export interface UseSyncedRouteProgressOptions {
  requestId: string | null;
  status: string | undefined;
  acceptedAt?: string | null;
  startedAt?: string | null;
  estimatedArrivalMinutes?: number | null;
  estimatedArrivalAt?: string | null;
  isArrivedAtOrigin?: boolean;
  hasApproachRoute: boolean;
  hasServiceRoute: boolean;
  approachRouteKey: string | null;
  shouldReduceMotion: boolean;
}

export interface SyncedRouteProgress {
  approachProgress: number;
  tripProgress: number | undefined;
  hasReachedOrigin: boolean;
  hasReachedDestination: boolean;
  showApproachLayer: boolean;
  isAnimatingTrip: boolean;
  remainingEtaText: string | null;
}

/**
 * Single source of truth for route progress across both client and provider apps.
 * Both phases are wall-clock anchored to server timestamps (`acceptedAt` and `startedAt`)
 * so both apps always display the exact same vehicle position and ETA countdown.
 */
export function useSyncedRouteProgress({
  requestId,
  status,
  acceptedAt,
  startedAt,
  estimatedArrivalMinutes,
  estimatedArrivalAt,
  isArrivedAtOrigin = false,
  hasApproachRoute,
  hasServiceRoute,
  approachRouteKey,
  shouldReduceMotion,
}: UseSyncedRouteProgressOptions): SyncedRouteProgress {
  const [nowMs, setNowMs] = useState<number | null>(null);

  const isAccepted = status === "Accepted";
  const isInProgress = status === "InProgress";
  const isCompleted = status === "Completed";

  const approachDurationMs = getApproachDurationMs(estimatedArrivalMinutes);

  useEffect(() => {
    if (!isAccepted || isArrivedAtOrigin || !estimatedArrivalAt) return;
    const immediate = window.setTimeout(() => setNowMs(Date.now()), 0);
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(interval);
    };
  }, [isAccepted, isArrivedAtOrigin, estimatedArrivalAt]);

  const approachProgress = useAnimatedProgress({
    active: isAccepted && !isArrivedAtOrigin && hasApproachRoute,
    completed: ((isAccepted && isArrivedAtOrigin) || isInProgress || isCompleted) && hasApproachRoute,
    durationMs: approachDurationMs,
    startedAtIso: acceptedAt,
    reducedMotion: shouldReduceMotion,
    resetKey: isAccepted ? approachRouteKey : null,
  });

  const hasReachedOrigin =
    isArrivedAtOrigin || (isAccepted && hasApproachRoute && approachProgress >= 0.99);

  const showApproachLayer = isAccepted && hasApproachRoute;

  const serviceCycleKey =
    requestId && (isInProgress || isCompleted)
      ? `${requestId}:${startedAt ?? "inprogress"}`
      : null;

  const rawTripProgress = useAnimatedProgress({
    active: isInProgress && hasServiceRoute,
    completed: isCompleted && hasServiceRoute,
    durationMs: DEFAULT_TRIP_DURATION_MS,
    startedAtIso: isInProgress || isCompleted ? startedAt : null,
    reducedMotion: shouldReduceMotion,
    resetKey: serviceCycleKey,
  });

  const tripProgress = (isInProgress || isCompleted) && hasServiceRoute ? rawTripProgress : undefined;

  const hasReachedDestination = hasServiceRoute
    ? (isInProgress || isCompleted) && (tripProgress ?? 0) >= 0.99
    : isInProgress || isCompleted;

  const isAnimatingTrip = (isInProgress || isCompleted) && hasServiceRoute && !hasReachedDestination;

  const remainingEtaText = formatRemainingEta(estimatedArrivalAt, estimatedArrivalMinutes, nowMs);

  return {
    approachProgress,
    tripProgress,
    hasReachedOrigin,
    hasReachedDestination,
    showApproachLayer,
    isAnimatingTrip,
    remainingEtaText,
  };
}
