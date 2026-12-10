"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  Car,
  CheckCircle2,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  ApiError,
  dispatchApi,
  formatMoney,
  STATUS_LABELS,
  type AssistanceRequestDto,
  type EstimatePriceResult,
  type ServiceType,
} from "@/lib/api";
import type { SelectedAddress } from "@/lib/address-search";
import { AddressAutocomplete } from "./address-autocomplete";
import { StatusBadge } from "./status-badge";

const SERVICE_OPTIONS: {
  type: ServiceType;
  label: string;
  subtitle: string;
  icon: typeof Truck;
}[] = [
  {
    type: "TowTruck",
    label: "Tow Truck",
    subtitle: "Standard winch",
    icon: Truck,
  },
  {
    type: "Flatbed",
    label: "Flatbed",
    subtitle: "Full platform",
    icon: Truck,
  },
  {
    type: "Taxi",
    label: "Taxi",
    subtitle: "Passenger ride",
    icon: Car,
  },
];

export const ORIGIN_PRESETS: SelectedAddress[] = [
  {
    address: "Praca da Se, Se, Sao Paulo - SP",
    latitude: -23.55052,
    longitude: -46.633308,
  },
  {
    address: "Av. Paulista, 1578 - Bela Vista, Sao Paulo - SP",
    latitude: -23.561414,
    longitude: -46.655882,
  },
];

export const DESTINATION_PRESETS: SelectedAddress[] = [
  {
    address: "Av. Paulista, 1578 - Bela Vista, Sao Paulo - SP",
    latitude: -23.561414,
    longitude: -46.655882,
  },
  {
    address: "Aeroporto de Congonhas, Vila Congonhas, Sao Paulo - SP",
    latitude: -23.626111,
    longitude: -46.656389,
  },
  {
    address: "Pinheiros, Sao Paulo - SP",
    latitude: -23.5673,
    longitude: -46.6939,
  },
];

const DEMO_INSURED_ID = "01945000-0000-7000-8000-000000000001";
const LIFECYCLE_STEPS = ["Searching", "Accepted", "InProgress", "Completed"] as const;

interface RequestAssistancePanelProps {
  serviceType: ServiceType;
  onServiceTypeChange: (serviceType: ServiceType) => void;
  origin: SelectedAddress | null;
  destination: SelectedAddress | null;
  onOriginChange: (address: SelectedAddress | null) => void;
  onDestinationChange: (address: SelectedAddress | null) => void;
  activeRequest: AssistanceRequestDto | null;
  onRequestCreated: (request: AssistanceRequestDto) => void;
  onRequestUpdated: (request: AssistanceRequestDto) => void;
}

export function RequestAssistancePanel({
  serviceType,
  onServiceTypeChange,
  origin,
  destination,
  onOriginChange,
  onDestinationChange,
  activeRequest,
  onRequestCreated,
  onRequestUpdated,
}: RequestAssistancePanelProps) {
  const shouldReduceMotion = useReducedMotion();

  const [vehiclePlate, setVehiclePlate] = useState("ABC1D23");
  const [vehicleModel, setVehicleModel] = useState("Toyota Corolla");
  const [vehicleColor, setVehicleColor] = useState("White");

  const [estimatesByService, setEstimatesByService] = useState<
    Partial<Record<ServiceType, EstimatePriceResult>>
  >({});
  const [isEstimating, setIsEstimating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);

  const requiresVehicle = serviceType === "TowTruck" || serviceType === "Flatbed";
  const requiresDestination = serviceType === "Taxi";

  useEffect(() => {
    if (!origin) {
      setEstimatesByService({});
      return;
    }

    let cancelled = false;
    setIsEstimating(true);

    Promise.all(
      SERVICE_OPTIONS.map(async (option) => {
        try {
          const result = await dispatchApi.estimatePrice({
            serviceType: option.type,
            originLatitude: origin.latitude,
            originLongitude: origin.longitude,
            destinationLatitude: destination?.latitude ?? null,
            destinationLongitude: destination?.longitude ?? null,
          });
          return [option.type, result] as const;
        } catch {
          return [option.type, undefined] as const;
        }
      }),
    ).then((entries) => {
      if (cancelled) return;
      const next: Partial<Record<ServiceType, EstimatePriceResult>> = {};
      for (const [type, value] of entries) {
        if (value) next[type] = value;
      }
      setEstimatesByService(next);
      setIsEstimating(false);
    });

    return () => {
      cancelled = true;
    };
  }, [origin, destination]);

  const selectedEstimate = estimatesByService[serviceType];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!origin) {
      toast.error("Please select a valid origin address from the suggestions.");
      return;
    }

    if (requiresDestination && !destination) {
      toast.error("Please select a valid destination address for taxi requests.");
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await dispatchApi.createRequest({
        insuredId: DEMO_INSURED_ID,
        serviceType,
        originLatitude: origin.latitude,
        originLongitude: origin.longitude,
        originAddress: origin.address,
        destinationLatitude: destination?.latitude ?? null,
        destinationLongitude: destination?.longitude ?? null,
        destinationAddress: destination?.address ?? null,
        vehiclePlate: requiresVehicle ? vehiclePlate : null,
        vehicleModel: requiresVehicle ? vehicleModel : null,
        vehicleColor: requiresVehicle ? vehicleColor : null,
      });

      const fullRequest = await dispatchApi.getRequest(created.requestId);
      onRequestCreated(fullRequest);
      toast.success("Assistance request dispatched. Searching nearby providers...");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to create request.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCancelActive() {
    if (!activeRequest) return;
    setIsCancelling(true);
    try {
      await dispatchApi.cancelRequest(activeRequest.id, "Cancelled by insured");
      const updated = await dispatchApi.getRequest(activeRequest.id);
      onRequestUpdated(updated);
      toast.info("Assistance request cancelled.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to cancel request.");
    } finally {
      setIsCancelling(false);
    }
  }

  const currentStepIndex = activeRequest
    ? LIFECYCLE_STEPS.indexOf(activeRequest.status as (typeof LIFECYCLE_STEPS)[number])
    : -1;

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleSubmit}
        className="surface-floating aurora-panel rounded-3xl p-6"
      >
        <div className="relative z-10">
          <div className="mb-5 flex items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold tracking-tight text-zinc-950">
              Request Assistance
            </h2>
            {selectedEstimate && (
              <span className="text-xs font-medium tabular-nums text-zinc-500">
                {selectedEstimate.distanceKilometers.toFixed(1)} km
              </span>
            )}
          </div>

          {/* Route inputs paired with crisp monochrome connector (○ ── ●) */}
          <div className="mb-5 flex items-stretch gap-3">
            <div className="flex flex-col items-center pt-8 pb-4" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full border-2 border-zinc-900 bg-white" />
              <span className="my-1.5 w-px flex-1 bg-zinc-300" />
              <span className="h-2.5 w-2.5 rounded-full bg-zinc-950" />
            </div>

            <div className="min-w-0 flex-1 space-y-3.5">
              <AddressAutocomplete
                label="Pick-up"
                placeholder="Where is the vehicle?"
                required
                value={origin}
                onChange={onOriginChange}
                presets={ORIGIN_PRESETS}
              />

              <AddressAutocomplete
                label={`Drop-off ${requiresDestination ? "(Required)" : "(Optional)"}`}
                placeholder="Where should we take it?"
                required={requiresDestination}
                value={destination}
                onChange={onDestinationChange}
                presets={DESTINATION_PRESETS}
              />
            </div>
          </div>

          {/* Service cards: clean monochrome hierarchy, zero rainbow gradients */}
          <div className="mb-5">
            <span className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Service
            </span>

            <div className="grid grid-cols-3 gap-2.5">
              {SERVICE_OPTIONS.map(({ type, label, subtitle, icon: Icon }) => {
                const selected = serviceType === type;
                const price = estimatesByService[type];

                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => onServiceTypeChange(type)}
                    className={`btn-press flex flex-col items-start rounded-xl border bg-white p-3 text-left ${
                      selected
                        ? "border-zinc-950 text-zinc-950 shadow-xs ring-1 ring-zinc-950"
                        : "border-zinc-200/90 text-zinc-600 hover:border-zinc-300 hover:bg-zinc-50/60 hover:text-zinc-950"
                    }`}
                  >
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors duration-150 ${
                        selected
                          ? "bg-zinc-950 text-white"
                          : "bg-zinc-100 text-zinc-700"
                      }`}
                    >
                      <Icon size={16} strokeWidth={2} absoluteStrokeWidth />
                    </div>

                    <span className="mt-2.5 text-xs font-semibold text-zinc-950">
                      {label}
                    </span>
                    <span className="text-[10px] text-zinc-500">{subtitle}</span>

                    <span className="mt-2 text-xs font-semibold tabular-nums text-zinc-950">
                      {price
                        ? formatMoney(price.estimatedAmount, price.currency)
                        : isEstimating
                          ? "..."
                          : "—"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Vehicle details */}
          <AnimatePresence initial={false}>
            {requiresVehicle && (
              <motion.div
                key="vehicle-fields"
                initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                className="mb-5 border-t border-zinc-200/70 pt-4"
              >
                <label className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  Vehicle
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={vehiclePlate}
                    onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                    placeholder="Plate"
                    required
                    className="w-full rounded-xl border border-zinc-300/90 bg-white px-2.5 py-2 font-mono text-xs uppercase text-zinc-950 outline-none transition-colors duration-150 focus:border-zinc-900"
                  />
                  <input
                    type="text"
                    value={vehicleModel}
                    onChange={(e) => setVehicleModel(e.target.value)}
                    placeholder="Model"
                    required
                    className="w-full rounded-xl border border-zinc-300/90 bg-white px-2.5 py-2 text-xs text-zinc-950 outline-none transition-colors duration-150 focus:border-zinc-900"
                  />
                  <input
                    type="text"
                    value={vehicleColor}
                    onChange={(e) => setVehicleColor(e.target.value)}
                    placeholder="Color"
                    className="w-full rounded-xl border border-zinc-300/90 bg-white px-2.5 py-2 text-xs text-zinc-950 outline-none transition-colors duration-150 focus:border-zinc-900"
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Primary CTA (optical alignment: ps-4 pe-3.5 with trailing arrow) */}
          <button
            type="submit"
            disabled={isSubmitting || !origin || (requiresDestination && !destination)}
            className="btn-press btn-primary-glow inline-flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 ps-4 pe-3.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            <span>
              {isSubmitting
                ? "Dispatching..."
                : selectedEstimate
                  ? `Dispatch ${serviceType === "TowTruck" ? "Tow Truck" : serviceType} · ${formatMoney(selectedEstimate.estimatedAmount, selectedEstimate.currency)}`
                  : "Confirm & Dispatch"}
            </span>
            <ArrowRight size={16} strokeWidth={2} absoluteStrokeWidth />
          </button>
        </div>
      </form>

      {/* Live Dispatch Tracker Card */}
      <AnimatePresence mode="wait">
        {activeRequest && (
          <motion.div
            key="active-dispatch-card"
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 6 }}
            transition={{ type: "spring", duration: 0.36, bounce: 0.12 }}
            className={`surface-floating aurora-panel overflow-hidden rounded-3xl ${
              activeRequest.status === "Searching" ? "aurora-searching" : ""
            }`}
          >
            <div className="relative z-10 p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Active Dispatch
                  </p>
                  <p className="font-mono text-xs font-semibold text-zinc-900">
                    #{activeRequest.id.slice(0, 8)}
                  </p>
                </div>
                <StatusBadge status={activeRequest.status} />
              </div>

              <div className="mt-4 grid grid-cols-4 gap-1.5">
                {LIFECYCLE_STEPS.map((step, idx) => {
                  const isDone =
                    currentStepIndex > idx || activeRequest.status === "Completed";
                  const isCurrent = activeRequest.status === step;
                  return (
                    <div key={step} className="space-y-1.5">
                      <div
                        className={`h-1.5 rounded-full transition-colors duration-200 ${
                          isCurrent
                            ? "bg-[#5b50f5]"
                            : isDone
                              ? "bg-emerald-500"
                              : "bg-zinc-200"
                        }`}
                      />
                      <p
                        className={`truncate text-[10px] font-medium ${
                          isCurrent
                            ? "text-zinc-950"
                            : isDone
                              ? "text-emerald-700"
                              : "text-zinc-400"
                        }`}
                      >
                        {STATUS_LABELS[step]}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="relative z-10 flex items-center justify-between bg-zinc-950 px-5 py-3.5 text-white">
              <div className="flex items-center gap-2">
                <CheckCircle2
                  size={16}
                  strokeWidth={2}
                  absoluteStrokeWidth
                  className="text-emerald-400"
                />
                <span className="text-sm font-semibold tabular-nums">
                  {formatMoney(
                    activeRequest.finalAmount ?? activeRequest.estimatedAmount,
                    activeRequest.currency,
                  )}
                </span>
              </div>

              {(activeRequest.status === "Searching" ||
                activeRequest.status === "Accepted") && (
                <button
                  type="button"
                  onClick={handleCancelActive}
                  disabled={isCancelling}
                  className="btn-press inline-flex items-center gap-1.5 rounded-xl bg-white/12 py-1.5 ps-2.5 pe-3 text-xs font-medium text-white hover:bg-white/20 disabled:opacity-50"
                >
                  <XCircle size={14} strokeWidth={2} absoluteStrokeWidth />
                  {isCancelling ? "Cancelling..." : "Cancel"}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
