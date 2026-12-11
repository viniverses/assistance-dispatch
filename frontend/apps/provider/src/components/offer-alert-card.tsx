"use client";

import { useEffect, useState } from "react";
import { Car, Check, Clock, Navigation, Truck, X } from "lucide-react";
import { toast } from "sonner";

import { formatMoney, SERVICE_LABELS } from "@dispatch/api";
import {
  formatRequestDestination,
  formatRequestOrigin,
  haversineKm,
  RouteEndpoints,
  type SelectedAddress,
} from "@dispatch/ui";

import { OFFER_ROUND_TIMEOUT_MS, type PendingOffer } from "@/lib/use-provider-dispatch";

const ETA_PRESETS_MIN = [1, 5, 10, 15, 20] as const;

interface OfferAlertCardProps {
  offer: PendingOffer;
  providerLocation: SelectedAddress;
  suggestedEtaMinutes?: number | null;
  isSelected: boolean;
  busyAction: string | null;
  onSelect: () => void;
  onAccept: (requestId: string, estimatedArrivalMinutes: number) => void;
  onDecline: (requestId: string) => void;
}

export function OfferAlertCard({
  offer,
  providerLocation,
  suggestedEtaMinutes,
  isSelected,
  busyAction,
  onSelect,
  onAccept,
  onDecline,
}: OfferAlertCardProps) {
  const [remainingMs, setRemainingMs] = useState(() =>
    Math.max(0, offer.expiresAt - offer.receivedAt),
  );
  const [etaDraft, setEtaDraft] = useState<string | null>(null);

  useEffect(() => {
    const tick = () => setRemainingMs(Math.max(0, offer.expiresAt - Date.now()));
    const immediate = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, 250);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(interval);
    };
  }, [offer.expiresAt]);

  const remainingSec = Math.ceil(remainingMs / 1000);
  const progressPct = Math.max(0, Math.min(100, (remainingMs / OFFER_ROUND_TIMEOUT_MS) * 100));

  const req = offer.request;
  const ServiceIcon = req.serviceType === "Taxi" ? Car : Truck;
  const distanceKm = haversineKm(
    providerLocation.latitude,
    providerLocation.longitude,
    req.originLatitude,
    req.originLongitude,
  );
  const defaultEtaMinutes = Math.min(
    180,
    Math.max(
      1,
      suggestedEtaMinutes && suggestedEtaMinutes > 0
        ? Math.round(suggestedEtaMinutes)
        : Math.round(distanceKm * 2.5) || 5,
    ),
  );
  const etaInput = etaDraft ?? String(defaultEtaMinutes);
  const parsedEta = Number.parseInt(etaInput, 10);
  const isEtaValid = Number.isInteger(parsedEta) && parsedEta >= 1 && parsedEta <= 180;

  const isAccepting = busyAction === `accept:${offer.requestId}`;
  const isDeclining = busyAction === `decline:${offer.requestId}`;
  const isDisabled = busyAction !== null || remainingSec === 0;

  function handleAcceptClick() {
    if (!isEtaValid) {
      toast.error("Inform a valid arrival ETA between 1 and 180 minutes.");
      return;
    }
    onAccept(offer.requestId, parsedEta);
  }

  return (
    <article
      onClick={onSelect}
      className={`enter-surface cursor-pointer rounded-2xl border bg-white p-4 transition-shadow duration-150 ${
        isSelected
          ? "border-zinc-950 shadow-md ring-1 ring-zinc-950"
          : "border-zinc-200/90 shadow-xs hover:border-zinc-300"
      }`}
    >
      {/* Top bar: Service + Round badge + Countdown */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-950 text-white">
            <ServiceIcon size={18} strokeWidth={2} absoluteStrokeWidth />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-semibold text-zinc-950">
                {SERVICE_LABELS[req.serviceType]}
              </p>
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                R{offer.roundNumber} · {offer.radiusKilometers} km
              </span>
            </div>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-500 tabular-nums">
              <Navigation size={11} strokeWidth={2} absoluteStrokeWidth />
              <span>~{distanceKm.toFixed(1)} km to pick-up</span>
              <span className="text-zinc-300">·</span>
              <span className="font-mono text-[11px] text-zinc-400">#{req.id.slice(0, 6)}</span>
            </p>
          </div>
        </div>

        <div className="text-right">
          <p className="text-sm font-bold tabular-nums text-zinc-950">
            {formatMoney(req.estimatedAmount, req.currency)}
          </p>
          <p
            className={`mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums ${
              remainingSec <= 15 ? "text-rose-600" : "text-indigo-600"
            }`}
          >
            <Clock size={11} strokeWidth={2} absoluteStrokeWidth />
            {remainingSec}s
          </p>
        </div>
      </div>

      {/* Round timeout progress bar (RN-03: 60s) */}
      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
        <div
          className={`h-full rounded-full transition-[width] duration-200 ease-linear ${
            remainingSec <= 15 ? "bg-rose-500" : "bg-[#5b50f5]"
          }`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Route & Vehicle info */}
      <div className="mt-3.5 border-t border-zinc-100 pt-3">
        <RouteEndpoints
          originText={formatRequestOrigin(req)}
          destinationText={formatRequestDestination(req)}
        />

        {req.vehiclePlate && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-zinc-50 px-3 py-1.5 text-xs text-zinc-600">
            <span className="font-mono font-semibold text-zinc-900">{req.vehiclePlate}</span>
            {req.vehicleModel && (
              <>
                <span className="text-zinc-300">·</span>
                <span className="truncate">{req.vehicleModel}</span>
              </>
            )}
            {req.vehicleColor && (
              <>
                <span className="text-zinc-300">·</span>
                <span>{req.vehicleColor}</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Estimated arrival time (ETA) input */}
      <div
        className="mt-3.5 rounded-xl border border-zinc-200/80 bg-zinc-50/80 p-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={`eta-${offer.requestId}`}
            className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500"
          >
            Arrival ETA (min)
          </label>
          <div className="flex items-center gap-1">
            {ETA_PRESETS_MIN.map((preset) => {
              const active = parsedEta === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setEtaDraft(String(preset))}
                  className={`btn-press rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums transition-colors duration-150 ${
                    active
                      ? "bg-zinc-950 text-white"
                      : "border border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-950"
                  }`}
                >
                  {preset}m
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-2 flex items-center gap-2">
          <input
            id={`eta-${offer.requestId}`}
            type="number"
            min={1}
            max={180}
            step={1}
            required
            value={etaInput}
            onChange={(e) => setEtaDraft(e.target.value)}
            className="w-20 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold tabular-nums text-zinc-950 outline-none focus:border-zinc-900"
          />
          <span className="text-[11px] text-zinc-500">Synced live with client route tracking</span>
        </div>
      </div>

      {/* RF-12 Accept / Decline CTAs */}
      <div className="mt-3.5 grid grid-cols-[1fr_auto] gap-2" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          disabled={isDisabled || !isEtaValid}
          onClick={handleAcceptClick}
          className="btn-press btn-primary-glow inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 ps-3 pe-3.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          <Check size={14} strokeWidth={2.25} absoluteStrokeWidth />
          {isAccepting
            ? "Accepting..."
            : isEtaValid
              ? `Accept · ETA ${parsedEta}m`
              : "Accept Offer"}
        </button>

        <button
          type="button"
          disabled={isDisabled}
          onClick={() => onDecline(offer.requestId)}
          className="btn-press inline-flex items-center justify-center gap-1 rounded-xl border border-zinc-200 bg-white py-2.5 ps-3 pe-3.5 text-xs font-semibold text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950 disabled:opacity-50"
        >
          <X size={14} strokeWidth={2} absoluteStrokeWidth />
          {isDeclining ? "..." : "Decline"}
        </button>
      </div>
    </article>
  );
}
