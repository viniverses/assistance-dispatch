"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { ApiError, dispatchApi, type ProviderDto } from "@dispatch/api";
import {
  getKnownAddressLabel,
  ORIGIN_PRESETS,
  reverseGeocodeAddress,
  type SelectedAddress,
} from "@dispatch/ui";

const GPS_HEARTBEAT_INTERVAL_MS = 30_000;
const GPS_FRESHNESS_LIMIT_SECONDS = 120;

export function useProviderLocation({
  provider,
  onLocationSynced,
}: {
  provider: ProviderDto | null;
  onLocationSynced?: (lat: number, lng: number, syncedAtIso: string) => void;
}) {
  const [manualLocation, setManualLocation] = useState<{
    providerId: string | null;
    value: SelectedAddress;
  } | null>(null);
  const [resolvedLabels, setResolvedLabels] = useState<Record<string, string>>({});
  const [syncedState, setSyncedState] = useState<{
    providerId: string;
    at: string;
  } | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isLocatingBrowser, setIsLocatingBrowser] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const providerId = provider?.id ?? null;
  const providerLat = provider?.lastLatitude ?? null;
  const providerLng = provider?.lastLongitude ?? null;
  const providerLocationUpdatedAt = provider?.locationUpdatedAt ?? null;

  const location = useMemo<SelectedAddress>(() => {
    if (manualLocation && manualLocation.providerId === providerId) {
      return manualLocation.value;
    }
    if (typeof providerLat === "number" && typeof providerLng === "number") {
      const coordKey = `${providerLat.toFixed(4)},${providerLng.toFixed(4)}`;
      const known = getKnownAddressLabel(providerLat, providerLng) ?? resolvedLabels[coordKey];
      return {
        address: known ?? `${providerLat.toFixed(4)}, ${providerLng.toFixed(4)}`,
        latitude: providerLat,
        longitude: providerLng,
      };
    }
    if (manualLocation && !providerId) {
      return manualLocation.value;
    }
    return ORIGIN_PRESETS[1];
  }, [manualLocation, providerId, providerLat, providerLng, resolvedLabels]);

  const lastSyncedAt = useMemo(() => {
    if (!providerId) return null;
    const localAt = syncedState?.providerId === providerId ? syncedState.at : null;
    if (localAt && providerLocationUpdatedAt) {
      return new Date(localAt).getTime() >= new Date(providerLocationUpdatedAt).getTime()
        ? localAt
        : providerLocationUpdatedAt;
    }
    return localAt ?? providerLocationUpdatedAt;
  }, [providerId, syncedState, providerLocationUpdatedAt]);

  const locationRef = useRef<SelectedAddress>(location);
  const providerRef = useRef<ProviderDto | null>(provider);
  const lastSyncedAtRef = useRef<string | null>(lastSyncedAt);
  const onLocationSyncedRef = useRef(onLocationSynced);

  useEffect(() => {
    locationRef.current = location;
    providerRef.current = provider;
    lastSyncedAtRef.current = lastSyncedAt;
    onLocationSyncedRef.current = onLocationSynced;
  });

  // Reverse-geocode provider's persisted backend coordinates asynchronously when unknown
  useEffect(() => {
    if (typeof providerLat !== "number" || typeof providerLng !== "number") {
      return;
    }
    if (getKnownAddressLabel(providerLat, providerLng)) {
      return;
    }
    const coordKey = `${providerLat.toFixed(4)},${providerLng.toFixed(4)}`;
    if (resolvedLabels[coordKey]) {
      return;
    }

    let cancelled = false;
    void reverseGeocodeAddress(providerLat, providerLng).then((resolved) => {
      if (!cancelled) {
        setResolvedLabels((prev) =>
          prev[coordKey] === resolved ? prev : { ...prev, [coordKey]: resolved },
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, [providerLat, providerLng, resolvedLabels]);

  const setLocation = useCallback((next: SelectedAddress) => {
    setManualLocation({
      providerId: providerRef.current?.id ?? null,
      value: next,
    });
  }, []);

  const canSendLocation = Boolean(
    provider && (provider.isAvailable || provider.activeRequestId !== null),
  );

  const syncLocationNow = useCallback(
    async (
      target?: { latitude: number; longitude: number },
      options?: { silent?: boolean },
    ): Promise<boolean> => {
      const currentProvider = providerRef.current;
      if (!currentProvider) return false;
      if (!currentProvider.isAvailable && !currentProvider.activeRequestId) {
        if (!options?.silent) {
          toast.info("Go online to publish your live GPS location.");
        }
        return false;
      }

      const coords = target ?? locationRef.current;
      setIsSyncing(true);
      try {
        await dispatchApi.updateProviderLocation(
          currentProvider.id,
          coords.latitude,
          coords.longitude,
        );
        const nowIso = new Date().toISOString();
        setSyncedState({ providerId: currentProvider.id, at: nowIso });
        setNowMs(Date.now());
        onLocationSyncedRef.current?.(coords.latitude, coords.longitude, nowIso);
        if (!options?.silent) {
          toast.success("GPS location updated.");
        }
        return true;
      } catch (err) {
        if (!options?.silent) {
          toast.error(err instanceof ApiError ? err.message : "Failed to update GPS location.");
        }
        return false;
      } finally {
        setIsSyncing(false);
      }
    },
    [],
  );

  // RF-11 / RN-02: Periodic 30s GPS heartbeat while available or on an active job
  useEffect(() => {
    if (!providerId || !canSendLocation) {
      return;
    }

    let initialTimer: number | null = null;
    const lastMs = lastSyncedAtRef.current ? new Date(lastSyncedAtRef.current).getTime() : 0;
    if (Date.now() - lastMs > 25_000) {
      initialTimer = window.setTimeout(() => {
        void syncLocationNow(undefined, { silent: true });
      }, 0);
    }

    const interval = window.setInterval(() => {
      void syncLocationNow(undefined, { silent: true });
    }, GPS_HEARTBEAT_INTERVAL_MS);

    return () => {
      if (initialTimer !== null) window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [providerId, canSendLocation, syncLocationNow]);

  // 1s ticker for live freshness badge
  useEffect(() => {
    if (!lastSyncedAt) return;
    const immediate = window.setTimeout(() => {
      setNowMs(Date.now());
    }, 0);
    const ticker = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(ticker);
    };
  }, [lastSyncedAt]);

  const setLocationAndSync = useCallback(
    async (next: SelectedAddress, options?: { silent?: boolean }) => {
      setLocation(next);
      const currentProvider = providerRef.current;
      if (
        currentProvider &&
        (currentProvider.isAvailable || currentProvider.activeRequestId !== null)
      ) {
        await syncLocationNow({ latitude: next.latitude, longitude: next.longitude }, options);
      }
    },
    [setLocation, syncLocationNow],
  );

  const updateFromCoordinates = useCallback(
    async (latitude: number, longitude: number, options?: { silent?: boolean }) => {
      const known = getKnownAddressLabel(latitude, longitude);
      const immediate: SelectedAddress = {
        address: known ?? `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`,
        latitude,
        longitude,
      };
      await setLocationAndSync(immediate, options);

      if (!known) {
        const resolved = await reverseGeocodeAddress(latitude, longitude);
        setManualLocation((prev) =>
          prev &&
          Math.abs(prev.value.latitude - latitude) < 0.0001 &&
          Math.abs(prev.value.longitude - longitude) < 0.0001
            ? { ...prev, value: { ...prev.value, address: resolved } }
            : prev,
        );
      }
    },
    [setLocationAndSync],
  );

  const useBrowserGeolocation = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error("Browser geolocation is unavailable.");
      return;
    }

    setIsLocatingBrowser(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setIsLocatingBrowser(false);
        void updateFromCoordinates(position.coords.latitude, position.coords.longitude, {
          silent: false,
        });
      },
      (error) => {
        setIsLocatingBrowser(false);
        toast.error(error.message || "Could not determine your GPS position.");
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }, [updateFromCoordinates]);

  const ageSeconds =
    lastSyncedAt && nowMs !== null
      ? Math.max(0, Math.floor((nowMs - new Date(lastSyncedAt).getTime()) / 1000))
      : null;
  const isFresh = ageSeconds !== null && ageSeconds <= GPS_FRESHNESS_LIMIT_SECONDS;

  return {
    location,
    setLocation,
    setLocationAndSync,
    updateFromCoordinates,
    syncLocationNow,
    useBrowserGeolocation,
    lastSyncedAt,
    ageSeconds,
    isFresh,
    isSyncing,
    isLocatingBrowser,
    canSendLocation,
  };
}
