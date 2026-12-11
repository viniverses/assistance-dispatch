import type { AssistanceRequestDto } from "@dispatch/api";

import { getKnownAddressLabel } from "./address-search";

export function formatRequestOrigin(
  req: AssistanceRequestDto,
  resolvedAddresses?: Record<string, string>,
): string {
  if (req.originAddress) return req.originAddress;
  const key = `${req.originLatitude.toFixed(4)},${req.originLongitude.toFixed(4)}`;
  return (
    getKnownAddressLabel(req.originLatitude, req.originLongitude) ??
    resolvedAddresses?.[key] ??
    `${req.originLatitude.toFixed(4)}, ${req.originLongitude.toFixed(4)}`
  );
}

export function formatRequestDestination(
  req: AssistanceRequestDto,
  resolvedAddresses?: Record<string, string>,
  emptyLabel = "On-site assistance",
): string {
  if (req.destinationAddress) return req.destinationAddress;
  if (req.destinationLatitude == null || req.destinationLongitude == null) {
    return emptyLabel;
  }
  const key = `${req.destinationLatitude.toFixed(4)},${req.destinationLongitude.toFixed(4)}`;
  return (
    getKnownAddressLabel(req.destinationLatitude, req.destinationLongitude) ??
    resolvedAddresses?.[key] ??
    `${req.destinationLatitude.toFixed(4)}, ${req.destinationLongitude.toFixed(4)}`
  );
}

export function formatClockTime(iso?: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatShortTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatBookingDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}
