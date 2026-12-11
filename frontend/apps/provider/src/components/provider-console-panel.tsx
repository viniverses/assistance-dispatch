"use client";

import { Crosshair, Power, Radar, RefreshCw, Satellite } from "lucide-react";

import { type AssistanceRequestDto, type ProviderDto, SERVICE_LABELS } from "@dispatch/api";
import type { SelectedAddress } from "@dispatch/ui";

import type { CompletedJobReceipt, PendingOffer } from "@/lib/use-provider-dispatch";

import { ActiveJobPanel, CompletedJobReceiptCard } from "./active-job-panel";
import { OfferAlertCard } from "./offer-alert-card";

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

interface ProviderConsolePanelProps {
  provider: ProviderDto;
  location: SelectedAddress;
  gpsAgeSeconds: number | null;
  gpsIsFresh: boolean;
  isSyncingGps: boolean;
  isMutatingSession: boolean;
  activeJob: AssistanceRequestDto | null;
  isArrivedOnSite: boolean;
  pendingOffers: PendingOffer[];
  selectedOfferId: string | null;
  completedReceipt: CompletedJobReceipt | null;
  suggestedApproachEtaMin: number | null;
  suggestedDistanceKm: number | null;
  busyAction: string | null;
  onToggleAvailability: (next: boolean) => void;
  onSyncGpsNow: () => void;
  onLocatePoint: (lngLat: [number, number]) => void;
  onSelectOffer: (requestId: string) => void;
  onAcceptOffer: (requestId: string, estimatedArrivalMinutes: number) => void;
  onDeclineOffer: (requestId: string) => void;
  onMarkArrived: (requestId: string) => void;
  onSyncGpsToPickup: (lat: number, lng: number) => void;
  onStartService: (requestId: string) => Promise<boolean>;
  onCompleteService: (requestId: string, actualDistanceKm: number) => Promise<boolean>;
  onDismissReceipt: () => void;
}

export function ProviderConsolePanel({
  provider,
  location,
  gpsAgeSeconds,
  gpsIsFresh,
  isSyncingGps,
  isMutatingSession,
  activeJob,
  isArrivedOnSite,
  pendingOffers,
  selectedOfferId,
  completedReceipt,
  suggestedApproachEtaMin,
  suggestedDistanceKm,
  busyAction,
  onToggleAvailability,
  onSyncGpsNow,
  onLocatePoint,
  onSelectOffer,
  onAcceptOffer,
  onDeclineOffer,
  onMarkArrived,
  onSyncGpsToPickup,
  onStartService,
  onCompleteService,
  onDismissReceipt,
}: ProviderConsolePanelProps) {
  const isListening = provider.isAvailable && !activeJob;

  return (
    <div
      className={`surface-floating aurora-panel rounded-3xl p-5 ${
        isListening || pendingOffers.length > 0 ? "aurora-searching" : ""
      }`}
    >
      <div className="relative z-10 space-y-4">
        {/* Provider Header + RF-10 Availability Toggle */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-zinc-950 text-xs font-bold tracking-wide text-white">
              {getInitials(provider.name)}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold tracking-tight text-zinc-950">
                {provider.name}
              </h2>
              <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                {provider.supportedServices.map((s) => SERVICE_LABELS[s]).join(" · ")}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={provider.isAvailable}
            disabled={isMutatingSession}
            onClick={() => onToggleAvailability(!provider.isAvailable)}
            className={`btn-press inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors duration-150 disabled:opacity-50 ${
              provider.isAvailable
                ? "bg-emerald-600 text-white shadow-xs hover:bg-emerald-700"
                : "border border-zinc-200 bg-zinc-100 text-zinc-700 hover:bg-zinc-200/80"
            }`}
          >
            <Power size={13} strokeWidth={2.25} absoluteStrokeWidth />
            {provider.isAvailable ? "Online" : "Offline"}
          </button>
        </div>

        {/* RF-11 / RN-02 Compact GPS Freshness Strip */}
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-zinc-200/80 bg-white/80 px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <Satellite
              size={14}
              strokeWidth={2}
              absoluteStrokeWidth
              className={
                !provider.isAvailable && !activeJob
                  ? "shrink-0 text-zinc-400"
                  : gpsIsFresh
                    ? "shrink-0 text-emerald-600"
                    : "shrink-0 text-amber-500"
              }
            />
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-zinc-900" title={location.address}>
                {location.address}
              </p>
              <p className="text-[10px] tabular-nums text-zinc-500">
                {!provider.isAvailable && !activeJob
                  ? "GPS heartbeat paused while offline"
                  : gpsAgeSeconds === null
                    ? "Waiting for first GPS ping..."
                    : gpsIsFresh
                      ? `Fresh (${gpsAgeSeconds}s ago · <2m rule)`
                      : `Stale (${gpsAgeSeconds}s ago) — sync required`}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {(provider.isAvailable || Boolean(activeJob)) && (
              <button
                type="button"
                onClick={onSyncGpsNow}
                disabled={isSyncingGps}
                title="Send GPS ping now"
                aria-label="Send GPS ping now"
                className="btn-press flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950 disabled:opacity-50"
              >
                <RefreshCw
                  size={13}
                  strokeWidth={2}
                  absoluteStrokeWidth
                  className={isSyncingGps ? "animate-spin" : ""}
                />
              </button>
            )}
            <button
              type="button"
              onClick={() => onLocatePoint([location.longitude, location.latitude])}
              title="Center map on my unit"
              aria-label="Center map on my unit"
              className="btn-press flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950"
            >
              <Crosshair size={13} strokeWidth={2} absoluteStrokeWidth />
            </button>
          </div>
        </div>

        <div className="h-px bg-zinc-200/70" />

        {/* Dynamic Operational Body */}
        {activeJob ? (
          <ActiveJobPanel
            job={activeJob}
            isArrivedOnSite={isArrivedOnSite}
            suggestedDistanceKm={suggestedDistanceKm}
            busyAction={busyAction}
            onLocatePoint={onLocatePoint}
            onMarkArrived={onMarkArrived}
            onSyncGpsToPickup={onSyncGpsToPickup}
            onStartService={onStartService}
            onCompleteService={onCompleteService}
          />
        ) : completedReceipt ? (
          <CompletedJobReceiptCard receipt={completedReceipt} onDismiss={onDismissReceipt} />
        ) : pendingOffers.length > 0 ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                Incoming Offers ({pendingOffers.length})
              </p>
              <span className="text-[11px] text-zinc-400">First to accept wins (RN-01)</span>
            </div>

            <div className="space-y-3">
              {pendingOffers.map((offer) => (
                <OfferAlertCard
                  key={offer.requestId}
                  offer={offer}
                  providerLocation={location}
                  suggestedEtaMinutes={
                    selectedOfferId === offer.requestId ? suggestedApproachEtaMin : null
                  }
                  isSelected={selectedOfferId === offer.requestId}
                  busyAction={busyAction}
                  onSelect={() => onSelectOffer(offer.requestId)}
                  onAccept={onAcceptOffer}
                  onDecline={onDeclineOffer}
                />
              ))}
            </div>
          </div>
        ) : provider.isAvailable ? (
          <div className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/70 p-5 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-[#5b50f5]">
              <Radar
                size={20}
                strokeWidth={2}
                absoluteStrokeWidth
                className="animate-pulse motion-reduce:animate-none"
              />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-zinc-950">
              Listening for nearby offers
            </h3>
            <p className="mt-1 text-xs text-zinc-500">
              You will receive real-time SignalR offers for{" "}
              <span className="font-medium text-zinc-700">
                {provider.supportedServices.map((s) => SERVICE_LABELS[s]).join(", ")}
              </span>{" "}
              within the expanding search radius (5 → 20 km).
            </p>
            <p className="mt-2.5 text-[11px] text-zinc-400">
              Tip: Drag your unit marker on the map to reposition closer to requests.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-5 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-zinc-200/80 text-zinc-600">
              <Power size={20} strokeWidth={2} absoluteStrokeWidth />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-zinc-950">You are currently offline</h3>
            <p className="mt-1 text-xs text-zinc-500">
              Switch online to publish your GPS coordinates and start receiving dispatch offers.
            </p>
            <button
              type="button"
              disabled={isMutatingSession}
              onClick={() => onToggleAvailability(true)}
              className="btn-press btn-primary-glow mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              <Power size={14} strokeWidth={2} absoluteStrokeWidth />
              Go Online Now
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
