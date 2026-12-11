"use client";

import { useEffect, useRef } from "react";

import { useMap } from "./map";

export const DEFAULT_MAP_CENTER: [number, number] = [-46.645, -23.56];
export const DEFAULT_MAP_ZOOM = 12.8;
export const DEFAULT_MAP_PITCH = 28;
export const DEFAULT_MAP_BEARING = 0;

function computeLeftPad(leftInsetPx: number): number {
  const isDesktop = typeof window !== "undefined" && window.innerWidth >= 1024;
  const viewportWidth = typeof window !== "undefined" ? window.innerWidth : 1440;
  return isDesktop ? Math.min(leftInsetPx, Math.round(viewportWidth * 0.5)) : 48;
}

export function BoundsSync({
  points,
  leftInsetPx,
}: {
  points: [number, number][];
  leftInsetPx: number;
}) {
  const { map, isLoaded } = useMap();
  const lastFittedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!map || !isLoaded || points.length === 0) return;

    const leftPad = computeLeftPad(leftInsetPx);

    if (points.length === 1) {
      const fitKey = `1:${points[0][0].toFixed(5)},${points[0][1].toFixed(5)}|${leftPad}`;
      if (lastFittedKeyRef.current === fitKey) return;
      lastFittedKeyRef.current = fitKey;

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

    const fitKey = `n:${minLng.toFixed(5)},${minLat.toFixed(5)},${maxLng.toFixed(5)},${maxLat.toFixed(5)}|${leftPad}`;
    if (lastFittedKeyRef.current === fitKey) return;
    lastFittedKeyRef.current = fitKey;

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

export function FocusSync({
  focusPoint,
  leftInsetPx,
}: {
  focusPoint?: { lngLat: [number, number]; nonce: number } | null;
  leftInsetPx: number;
}) {
  const { map, isLoaded } = useMap();
  const lastHandledNonceRef = useRef<number | null>(null);
  const leftInsetRef = useRef(leftInsetPx);

  useEffect(() => {
    leftInsetRef.current = leftInsetPx;
  }, [leftInsetPx]);

  useEffect(() => {
    if (!map || !isLoaded || !focusPoint) return;
    if (lastHandledNonceRef.current === focusPoint.nonce) return;
    lastHandledNonceRef.current = focusPoint.nonce;

    const leftPad = computeLeftPad(leftInsetRef.current);

    map.flyTo({
      center: focusPoint.lngLat,
      zoom: 15,
      pitch: 32,
      padding: { top: 96, right: 96, bottom: 110, left: leftPad },
      duration: 600,
    });
  }, [map, isLoaded, focusPoint]);

  return null;
}

export function ResetSync({ resetNonce }: { resetNonce: number }) {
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
