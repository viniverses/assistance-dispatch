"use client";

import { useEffect, useMemo, useState } from "react";
import { Car, CheckCircle2, Clock, Crosshair, Flag, MapPin, Play, Truck } from "lucide-react";
import { toast } from "sonner";

import { type AssistanceRequestDto, formatMoney, SERVICE_LABELS } from "@dispatch/api";
import {
  formatClockTime,
  formatRequestDestination,
  formatRequestOrigin,
  formatShortTime,
  haversineKm,
  RouteEndpoints,
  StatusBadge,
} from "@dispatch/ui";

import { ARRIVAL_TIMEOUT_MS, type CompletedJobReceipt } from "@/lib/use-provider-dispatch";

const EXECUTION_STEPS = [
  { key: "en_route", label: "En Route" },
  { key: "on_site", label: "On Site" },
  { key: "in_progress", label: "In Progress" },
  { key: "completed", label: "Completed" },
] as const;

interface ActiveJobPanelProps {
  job: AssistanceRequestDto;
  isArrivedOnSite: boolean;
  suggestedDistanceKm: number | null;
  busyAction: string | null;
  onLocatePoint: (lngLat: [number, number]) => void;
  onMarkArrived: (requestId: string) => void;
  onSyncGpsToPickup: (lat: number, lng: number) => void;
  onStartService: (requestId: string) => Promise<boolean>;
  onCompleteService: (requestId: string, actualDistanceKm: number) => Promise<boolean>;
}

export function ActiveJobPanel({
  job,
  isArrivedOnSite,
  suggestedDistanceKm,
  busyAction,
  onLocatePoint,
  onMarkArrived,
  onSyncGpsToPickup,
  onStartService,
  onCompleteService,
}: ActiveJobPanelProps) {
  const defaultDistanceKm = useMemo(() => {
    if (suggestedDistanceKm && suggestedDistanceKm > 0) {
      return Number(suggestedDistanceKm.toFixed(1));
    }
    if (job.destinationLatitude != null && job.destinationLongitude != null) {
      const straight = haversineKm(
        job.originLatitude,
        job.originLongitude,
        job.destinationLatitude,
        job.destinationLongitude,
      );
      return Number(Math.max(1, straight).toFixed(1));
    }
    return 5.0;
  }, [suggestedDistanceKm, job]);

  const [distanceDraft, setDistanceDraft] = useState<{
    jobId: string;
    value: string;
  } | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const distanceInput =
    distanceDraft?.jobId === job.id ? distanceDraft.value : defaultDistanceKm.toFixed(1);

  // RN-08: 30-minute arrival deadline countdown while Accepted
  const isWaitingArrival = job.status === "Accepted" && Boolean(job.acceptedAt);
  useEffect(() => {
    if (!isWaitingArrival) return;
    const immediate = window.setTimeout(() => {
      setNowMs(Date.now());
    }, 0);
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(timer);
    };
  }, [isWaitingArrival]);

  const arrivalRemainingMs =
    isWaitingArrival && job.acceptedAt && nowMs !== null
      ? Math.max(0, new Date(job.acceptedAt).getTime() + ARRIVAL_TIMEOUT_MS - nowMs)
      : null;

  const currentStepIndex =
    job.status === "Completed" ? 3 : job.status === "InProgress" ? 2 : isArrivedOnSite ? 1 : 0;

  const ServiceIcon = job.serviceType === "Taxi" ? Car : Truck;
  const originText = formatRequestOrigin(job);
  const destinationText = formatRequestDestination(job);

  const isStarting = busyAction === `start:${job.id}`;
  const isCompleting = busyAction === `complete:${job.id}`;

  const arrivalCountdownLabel = useMemo(() => {
    if (arrivalRemainingMs === null) return null;
    const totalSec = Math.floor(arrivalRemainingMs / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }, [arrivalRemainingMs]);

  const timelineItems = [
    { label: "Requested", time: formatClockTime(job.createdAt), done: true },
    { label: "Accepted", time: formatClockTime(job.acceptedAt), done: Boolean(job.acceptedAt) },
    { label: "Started", time: formatClockTime(job.startedAt), done: Boolean(job.startedAt) },
    { label: "Completed", time: formatClockTime(job.completedAt), done: Boolean(job.completedAt) },
  ];

  async function handleCompleteSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(distanceInput.replace(",", "."));
    if (!Number.isFinite(parsed) || parsed < 0) {
      toast.error("Enter a valid non-negative distance in kilometers.");
      return;
    }
    await onCompleteService(job.id, Number(parsed.toFixed(2)));
  }

  return (
    <div className="space-y-4">
      {/* Job header + Locate */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-semibold text-zinc-900">
            #{job.id.slice(0, 8)}
          </span>
          <StatusBadge status={job.status} />
        </div>

        <button
          type="button"
          onClick={() => onLocatePoint([job.originLongitude, job.originLatitude])}
          className="btn-press inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white py-1 ps-2.5 pe-3 text-xs font-medium text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50"
        >
          <Crosshair size={12} strokeWidth={2} absoluteStrokeWidth />
          Pick-up
        </button>
      </div>

      {/* 4-Step Operational Progress Bar (RF-13: En Route -> On Site -> In Progress -> Completed) */}
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-base font-bold tracking-tight text-zinc-950">
            {job.status === "InProgress"
              ? "Executing Assistance"
              : isArrivedOnSite
                ? "Arrived at Pick-up"
                : "Heading to Pick-up"}
          </h3>

          {arrivalCountdownLabel && (
            <span
              title="RN-08 arrival deadline before automatic reassignment"
              className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-amber-700 ring-1 ring-amber-200/80"
            >
              <Clock size={11} strokeWidth={2} absoluteStrokeWidth />
              {arrivalCountdownLabel}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs text-zinc-500">
          {job.status === "InProgress"
            ? "Record the actual distance traveled to compute the final fare."
            : isArrivedOnSite
              ? "Confirm service start to begin assistance and cancel the arrival timer."
              : job.estimatedArrivalMinutes != null
                ? `Informed ETA: ${job.estimatedArrivalMinutes} min${
                    job.estimatedArrivalAt ? ` (~${formatShortTime(job.estimatedArrivalAt)})` : ""
                  } · RN-08 arrival limit applies.`
                : "Drive to the insured's pick-up point within 30 minutes (RN-08)."}
        </p>

        <div className="mt-3.5 grid grid-cols-4 gap-1.5">
          {EXECUTION_STEPS.map((step, idx) => {
            const isDone = currentStepIndex > idx;
            const isCurrent = currentStepIndex === idx;
            return (
              <div key={step.key} className="space-y-1.5">
                <div
                  className={`h-1.5 rounded-full transition-colors duration-200 ${
                    isCurrent ? "bg-[#5b50f5]" : isDone ? "bg-emerald-500" : "bg-zinc-200"
                  }`}
                />
                <p
                  className={`truncate text-[10px] font-medium ${
                    isCurrent ? "text-zinc-950" : isDone ? "text-emerald-700" : "text-zinc-400"
                  }`}
                >
                  {step.label}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Route & Vehicle card */}
      <div className="rounded-2xl border border-zinc-200/80 bg-white/85 p-4">
        <div className="flex items-center justify-between pb-3">
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-900">
            <ServiceIcon size={14} strokeWidth={2} absoluteStrokeWidth />
            {SERVICE_LABELS[job.serviceType]}
          </span>
          {job.vehiclePlate && (
            <span className="text-xs text-zinc-500">
              <span className="font-mono font-semibold text-zinc-800">{job.vehiclePlate}</span>
              {job.vehicleModel ? ` · ${job.vehicleModel}` : ""}
              {job.vehicleColor ? ` · ${job.vehicleColor}` : ""}
            </span>
          )}
        </div>

        <RouteEndpoints
          originText={originText}
          destinationText={destinationText}
          className="border-t border-zinc-100 pt-3"
        />
      </div>

      {/* Timestamps & Estimated Fare */}
      <div className="rounded-2xl border border-zinc-200/80 bg-white/85 p-4">
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
          {timelineItems.map((item) => (
            <div key={item.label} className="flex items-center justify-between">
              <span className={item.done ? "text-zinc-700" : "text-zinc-400"}>{item.label}</span>
              <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                {item.time ?? "—"}
              </span>
            </div>
          ))}
        </div>

        <div className="mt-3 flex items-center justify-between border-t border-zinc-100 pt-3">
          <span className="text-xs font-medium text-zinc-500">Estimated Fare</span>
          <span className="text-base font-bold tabular-nums text-zinc-950">
            {formatMoney(job.estimatedAmount, job.currency)}
          </span>
        </div>
      </div>

      {/* RF-13 Operational Action Area */}
      {job.status === "Accepted" && !isArrivedOnSite && (
        <div className="space-y-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => {
              onSyncGpsToPickup(job.originLatitude, job.originLongitude);
              onMarkArrived(job.id);
            }}
            className="btn-press btn-primary-glow inline-flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 ps-3.5 pe-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            <MapPin size={16} strokeWidth={2} absoluteStrokeWidth />
            Arrived at Pick-up
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void onStartService(job.id)}
            className="btn-press inline-flex w-full items-center justify-center gap-1.5 rounded-2xl border border-zinc-200 bg-white py-2.5 ps-3 pe-3.5 text-xs font-semibold text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950 disabled:opacity-50"
          >
            <Play size={13} strokeWidth={2} absoluteStrokeWidth />
            {isStarting ? "Starting..." : "Skip straight to Start Service"}
          </button>
        </div>
      )}

      {job.status === "Accepted" && isArrivedOnSite && (
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => void onStartService(job.id)}
          className="btn-press btn-primary-glow inline-flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 ps-3.5 pe-4 text-sm font-semibold text-white disabled:opacity-50"
        >
          <Play size={16} strokeWidth={2} absoluteStrokeWidth />
          {isStarting ? "Starting Service..." : "Start Service"}
        </button>
      )}

      {job.status === "InProgress" && (
        <form onSubmit={handleCompleteSubmit} className="space-y-3">
          <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="actual-distance-km" className="text-xs font-semibold text-zinc-900">
                Actual Distance (km)
              </label>
              <button
                type="button"
                onClick={() => setDistanceDraft(null)}
                className="text-[11px] font-medium text-indigo-600 hover:underline"
              >
                Use route ({defaultDistanceKm.toFixed(1)} km)
              </button>
            </div>
            <input
              id="actual-distance-km"
              type="number"
              step="0.1"
              min="0"
              max="2000"
              required
              value={distanceInput}
              onChange={(e) => setDistanceDraft({ jobId: job.id, value: e.target.value })}
              className="mt-2 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono text-sm font-semibold tabular-nums text-zinc-950 outline-none focus:border-zinc-900"
            />
            <p className="mt-1.5 text-[11px] text-zinc-500">
              Final price is calculated on the server using the service tariff & minimum fare
              (RN-06).
            </p>
          </div>

          <button
            type="submit"
            disabled={busyAction !== null}
            className="btn-press inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-3.5 ps-3.5 pe-4 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
          >
            <Flag size={16} strokeWidth={2} absoluteStrokeWidth />
            {isCompleting ? "Completing..." : "Complete Service"}
          </button>
        </form>
      )}
    </div>
  );
}

export function CompletedJobReceiptCard({
  receipt,
  onDismiss,
}: {
  receipt: CompletedJobReceipt;
  onDismiss: () => void;
}) {
  return (
    <div className="enter-surface space-y-4">
      <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-4 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-xs">
          <CheckCircle2 size={22} strokeWidth={2} absoluteStrokeWidth />
        </div>
        <h3 className="mt-3 text-base font-bold tracking-tight text-zinc-950">Service Completed</h3>
        <p className="mt-0.5 text-xs text-zinc-600">
          #{receipt.request.id.slice(0, 8)} · {SERVICE_LABELS[receipt.request.serviceType]} ·{" "}
          {receipt.actualDistanceKilometers.toFixed(1)} km recorded
        </p>

        <div className="mt-4 rounded-xl bg-white/90 px-4 py-3 shadow-xs">
          <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            Final Fare Calculated
          </p>
          <p className="mt-0.5 font-heading text-2xl font-bold tabular-nums text-zinc-950">
            {formatMoney(receipt.finalAmount, receipt.currency)}
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            Estimated was {formatMoney(receipt.request.estimatedAmount, receipt.currency)}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onDismiss}
        className="btn-press btn-primary-glow inline-flex w-full items-center justify-center rounded-2xl py-3 text-sm font-semibold text-white"
      >
        Back to Standby
      </button>
    </div>
  );
}
