"use client";

import { memo } from "react";
import { Car, Truck } from "lucide-react";
import {
  MapMarker,
  MarkerContent,
  MarkerPopup,
} from "@/components/ui/map";
import { SERVICE_LABELS, type ProviderDto } from "@/lib/api";

export type ProviderWithLocation = ProviderDto & {
  lastLatitude: number;
  lastLongitude: number;
};

export const ProviderMarkers = memo(function ProviderMarkers({
  providers,
  assignedProviderId,
  hideStaticAssignedMarker,
}: {
  providers: ProviderWithLocation[];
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
        const statusDotClass = !provider.isAvailable
          ? "bg-zinc-400"
          : provider.activeRequestId
            ? "bg-amber-500"
            : "bg-emerald-500";
        const statusTextClass = !provider.isAvailable
          ? "text-zinc-500"
          : provider.activeRequestId
            ? "text-amber-700"
            : "text-emerald-700";
        const statusLabel = !provider.isAvailable
          ? "Offline"
          : provider.activeRequestId
            ? "On active job"
            : "Available";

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
                {provider.supportedServices.map((s) => SERVICE_LABELS[s]).join(" · ")}
              </p>
              <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2 text-xs">
                <span className={`inline-flex items-center gap-1.5 font-medium ${statusTextClass}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass}`} />
                  {statusLabel}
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
