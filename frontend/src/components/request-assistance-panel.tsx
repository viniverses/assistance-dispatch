"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, Car, Truck } from "lucide-react";
import { toast } from "sonner";
import {
  ApiError,
  dispatchApi,
  formatMoney,
  SERVICE_LABELS,
  type AssistanceRequestDto,
  type EstimatePriceResult,
  type ServiceType,
} from "@/lib/api";
import {
  DESTINATION_PRESETS,
  ORIGIN_PRESETS,
  type SelectedAddress,
} from "@/lib/address-search";
import { AddressAutocomplete } from "./address-autocomplete";

const SERVICE_OPTIONS: {
  type: ServiceType;
  label: string;
  subtitle: string;
  icon: typeof Truck;
}[] = [
  {
    type: "TowTruck",
    label: SERVICE_LABELS.TowTruck,
    subtitle: "Standard winch",
    icon: Truck,
  },
  {
    type: "Flatbed",
    label: SERVICE_LABELS.Flatbed,
    subtitle: "Full platform",
    icon: Truck,
  },
  {
    type: "Taxi",
    label: SERVICE_LABELS.Taxi,
    subtitle: "Passenger ride",
    icon: Car,
  },
];

const DEMO_INSURED_ID = "01945000-0000-7000-8000-000000000001";

interface RequestAssistancePanelProps {
  serviceType: ServiceType;
  onServiceTypeChange: (serviceType: ServiceType) => void;
  origin: SelectedAddress | null;
  destination: SelectedAddress | null;
  onOriginChange: (address: SelectedAddress | null) => void;
  onDestinationChange: (address: SelectedAddress | null) => void;
  onRequestCreated: (request: AssistanceRequestDto) => void;
}

export function RequestAssistancePanel({
  serviceType,
  onServiceTypeChange,
  origin,
  destination,
  onOriginChange,
  onDestinationChange,
  onRequestCreated,
}: RequestAssistancePanelProps) {
  const shouldReduceMotion = useReducedMotion();

  const [vehiclePlate, setVehiclePlate] = useState("ABC1D23");
  const [vehicleModel, setVehicleModel] = useState("Toyota Corolla");
  const [vehicleColor, setVehicleColor] = useState("White");

  const [estimateState, setEstimateState] = useState<{
    key: string;
    results: Partial<Record<ServiceType, EstimatePriceResult>>;
  }>({ key: "", results: {} });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const requiresVehicle = serviceType === "TowTruck" || serviceType === "Flatbed";
  const requiresDestination = serviceType === "Taxi";

  const estimateKey = origin
    ? `${origin.latitude.toFixed(6)},${origin.longitude.toFixed(6)}|${
        destination
          ? `${destination.latitude.toFixed(6)},${destination.longitude.toFixed(6)}`
          : ""
      }`
    : "";

  const estimatesByService =
    estimateKey && estimateState.key === estimateKey ? estimateState.results : {};
  const isEstimating = Boolean(estimateKey && estimateState.key !== estimateKey);

  useEffect(() => {
    if (!origin || !estimateKey) {
      return;
    }

    const controller = new AbortController();

    Promise.all(
      SERVICE_OPTIONS.map(async (option) => {
        if (option.type === "Taxi" && !destination) {
          return [option.type, undefined] as const;
        }
        try {
          const result = await dispatchApi.estimatePrice(
            {
              serviceType: option.type,
              originLatitude: origin.latitude,
              originLongitude: origin.longitude,
              destinationLatitude: destination?.latitude ?? null,
              destinationLongitude: destination?.longitude ?? null,
            },
            controller.signal,
          );
          return [option.type, result] as const;
        } catch {
          return [option.type, undefined] as const;
        }
      }),
    ).then((entries) => {
      if (controller.signal.aborted) return;
      const next: Partial<Record<ServiceType, EstimatePriceResult>> = {};
      for (const [type, value] of entries) {
        if (value) next[type] = value;
      }
      setEstimateState({ key: estimateKey, results: next });
    });

    return () => {
      controller.abort();
    };
  }, [origin, destination, estimateKey]);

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

    const trimmedPlate = vehiclePlate.trim().toUpperCase();
    const trimmedModel = vehicleModel.trim();
    const trimmedColor = vehicleColor.trim();

    if (requiresVehicle && (!trimmedPlate || !trimmedModel)) {
      toast.error("Please provide vehicle plate and model.");
      return;
    }

    if (
      destination &&
      Math.abs(origin.latitude - destination.latitude) < 0.0001 &&
      Math.abs(origin.longitude - destination.longitude) < 0.0001
    ) {
      toast.warning("Pick-up and drop-off points are identical; pricing as 0 km.");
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
        vehiclePlate: requiresVehicle ? trimmedPlate : null,
        vehicleModel: requiresVehicle ? trimmedModel : null,
        vehicleColor: requiresVehicle ? trimmedColor || null : null,
      });

      const fullRequest = await dispatchApi.getRequest(created.requestId).catch(
        (): AssistanceRequestDto => ({
          id: created.requestId,
          insuredId: DEMO_INSURED_ID,
          serviceType,
          status: created.status,
          originLatitude: origin.latitude,
          originLongitude: origin.longitude,
          originAddress: origin.address,
          destinationLatitude: destination?.latitude ?? null,
          destinationLongitude: destination?.longitude ?? null,
          destinationAddress: destination?.address ?? null,
          vehiclePlate: requiresVehicle ? trimmedPlate : null,
          vehicleModel: requiresVehicle ? trimmedModel : null,
          vehicleColor: requiresVehicle ? trimmedColor || null : null,
          estimatedAmount: created.estimatedAmount,
          finalAmount: null,
          currency: created.currency,
          acceptedProviderId: null,
          createdAt: new Date().toISOString(),
        }),
      );

      onRequestCreated(fullRequest);
      toast.success("Assistance request dispatched. Searching nearby providers...");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to create request.");
    } finally {
      setIsSubmitting(false);
    }
  }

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

          {/* Service cards */}
          <div className="mb-5">
            <span
              id="service-type-label"
              className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-zinc-400"
            >
              Service
            </span>

            <div
              role="group"
              aria-labelledby="service-type-label"
              className="grid grid-cols-3 gap-2.5"
            >
              {SERVICE_OPTIONS.map(({ type, label, subtitle, icon: Icon }) => {
                const selected = serviceType === type;
                const price = estimatesByService[type];

                return (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={selected}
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
                <span className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  Vehicle
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    aria-label="Vehicle plate"
                    maxLength={20}
                    value={vehiclePlate}
                    onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                    placeholder="Plate"
                    required
                    className="w-full rounded-xl border border-zinc-300/90 bg-white px-2.5 py-2 font-mono text-xs uppercase text-zinc-950 outline-none transition-colors duration-150 focus:border-zinc-900"
                  />
                  <input
                    type="text"
                    aria-label="Vehicle model"
                    maxLength={100}
                    value={vehicleModel}
                    onChange={(e) => setVehicleModel(e.target.value)}
                    placeholder="Model"
                    required
                    className="w-full rounded-xl border border-zinc-300/90 bg-white px-2.5 py-2 text-xs text-zinc-950 outline-none transition-colors duration-150 focus:border-zinc-900"
                  />
                  <input
                    type="text"
                    aria-label="Vehicle color"
                    maxLength={50}
                    value={vehicleColor}
                    onChange={(e) => setVehicleColor(e.target.value)}
                    placeholder="Color"
                    className="w-full rounded-xl border border-zinc-300/90 bg-white px-2.5 py-2 text-xs text-zinc-950 outline-none transition-colors duration-150 focus:border-zinc-900"
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Primary CTA */}
          <button
            type="submit"
            disabled={isSubmitting || !origin || (requiresDestination && !destination)}
            className="btn-press btn-primary-glow inline-flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 ps-4 pe-3.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            <span>
              {isSubmitting
                ? "Dispatching..."
                : selectedEstimate
                  ? `Dispatch ${SERVICE_LABELS[serviceType]} · ${formatMoney(selectedEstimate.estimatedAmount, selectedEstimate.currency)}`
                  : "Confirm & Dispatch"}
            </span>
            <ArrowRight size={16} strokeWidth={2} absoluteStrokeWidth />
          </button>
        </div>
      </form>
    </div>
  );
}
