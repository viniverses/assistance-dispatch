"use client";

import { useState } from "react";
import { ArrowRight, Car, Check, KeyRound, Radio, RefreshCw, Truck } from "lucide-react";
import { toast } from "sonner";

import { type ProviderDto, SERVICE_LABELS, type ServiceType } from "@dispatch/api";
import { AddressAutocomplete, ORIGIN_PRESETS, type SelectedAddress } from "@dispatch/ui";

import type { RecentProviderEntry } from "@/lib/use-provider-session";

const SERVICE_OPTIONS: {
  type: ServiceType;
  label: string;
  subtitle: string;
  icon: typeof Truck;
}[] = [
  { type: "TowTruck", label: SERVICE_LABELS.TowTruck, subtitle: "Standard winch", icon: Truck },
  { type: "Flatbed", label: SERVICE_LABELS.Flatbed, subtitle: "Full platform", icon: Truck },
  { type: "Taxi", label: SERVICE_LABELS.Taxi, subtitle: "Passenger ride", icon: Car },
];

interface ProviderOnboardingPanelProps {
  onlineProviders: ProviderDto[];
  recentProviders: RecentProviderEntry[];
  location: SelectedAddress;
  isSubmitting: boolean;
  onLocationChange: (address: SelectedAddress) => void;
  onRefreshOnline: () => void;
  onRegister: (params: {
    name: string;
    phoneNumber?: string | null;
    supportedServices: ServiceType[];
    initialLocation: SelectedAddress;
    goOnlineImmediately: boolean;
  }) => Promise<ProviderDto | null>;
  onConnectById: (providerId: string) => Promise<ProviderDto | null>;
}

export function ProviderOnboardingPanel({
  onlineProviders,
  recentProviders,
  location,
  isSubmitting,
  onLocationChange,
  onRefreshOnline,
  onRegister,
  onConnectById,
}: ProviderOnboardingPanelProps) {
  const [mode, setMode] = useState<"register" | "connect">("register");
  const [name, setName] = useState("Lucas Tow Unit #1");
  const [phoneNumber, setPhoneNumber] = useState("+55 (11) 98810-4421");
  const [supportedServices, setSupportedServices] = useState<ServiceType[]>([
    "TowTruck",
    "Flatbed",
  ]);
  const [goOnlineImmediately, setGoOnlineImmediately] = useState(true);
  const [providerIdInput, setProviderIdInput] = useState("");

  function toggleService(type: ServiceType) {
    setSupportedServices((prev) =>
      prev.includes(type) ? prev.filter((item) => item !== type) : [...prev, type],
    );
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Please enter a provider name.");
      return;
    }
    if (supportedServices.length === 0) {
      toast.error("Select at least one supported service type.");
      return;
    }

    await onRegister({
      name,
      phoneNumber,
      supportedServices,
      initialLocation: location,
      goOnlineImmediately,
    });
  }

  async function handleConnectSubmit(e: React.FormEvent) {
    e.preventDefault();
    await onConnectById(providerIdInput);
  }

  return (
    <div className="surface-floating aurora-panel rounded-3xl p-6">
      <div className="relative z-10">
        <div className="mb-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Provider Console
          </p>
          <h1 className="mt-0.5 text-xl font-bold tracking-tight text-zinc-950">
            Connect Dispatch Unit
          </h1>
          <p className="mt-1 text-xs text-zinc-500">
            Register a new roadside unit or resume an existing provider to receive real-time offers.
          </p>
        </div>

        {/* Crisp underline tabs matching client HistoryPanel */}
        <div
          role="tablist"
          aria-label="Provider onboarding mode"
          className="mb-5 flex items-center gap-6 border-b border-zinc-200/80"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            onClick={() => setMode("register")}
            className={`relative pb-2.5 text-sm font-medium transition-colors duration-150 ${
              mode === "register" ? "text-zinc-950" : "text-zinc-400 hover:text-zinc-700"
            }`}
          >
            Register Unit
            {mode === "register" && (
              <span className="absolute right-0 bottom-0 left-0 h-0.5 rounded-full bg-zinc-950" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === "connect"}
            onClick={() => {
              setMode("connect");
              onRefreshOnline();
            }}
            className={`relative pb-2.5 text-sm font-medium transition-colors duration-150 ${
              mode === "connect" ? "text-zinc-950" : "text-zinc-400 hover:text-zinc-700"
            }`}
          >
            Connect Existing
            {onlineProviders.length > 0 && (
              <span className="ml-1.5 rounded-full bg-zinc-100 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-zinc-700">
                {onlineProviders.length}
              </span>
            )}
            {mode === "connect" && (
              <span className="absolute right-0 bottom-0 left-0 h-0.5 rounded-full bg-zinc-950" />
            )}
          </button>
        </div>

        {mode === "register" ? (
          <form onSubmit={handleRegisterSubmit} className="space-y-4">
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="provider-name"
                  className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-500"
                >
                  Unit / Driver Name
                </label>
                <input
                  id="provider-name"
                  type="text"
                  required
                  maxLength={200}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Carlos Tow Unit #2"
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 outline-none transition-colors duration-150 placeholder:text-zinc-400 focus:border-zinc-900"
                />
              </div>

              <div>
                <label
                  htmlFor="provider-phone"
                  className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-500"
                >
                  Phone (Optional)
                </label>
                <input
                  id="provider-phone"
                  type="tel"
                  maxLength={30}
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+55 (11) 99999-0000"
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 outline-none transition-colors duration-150 placeholder:text-zinc-400 focus:border-zinc-900"
                />
              </div>
            </div>

            {/* Supported services multi-select cards matching client RequestAssistancePanel */}
            <div>
              <span
                id="provider-services-label"
                className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-zinc-400"
              >
                Supported Services
              </span>
              <div
                role="group"
                aria-labelledby="provider-services-label"
                className="grid grid-cols-3 gap-2.5"
              >
                {SERVICE_OPTIONS.map(({ type, label, subtitle, icon: Icon }) => {
                  const selected = supportedServices.includes(type);
                  return (
                    <button
                      key={type}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleService(type)}
                      className={`btn-press relative flex flex-col items-start rounded-xl border bg-white p-3 text-left ${
                        selected
                          ? "border-zinc-950 text-zinc-950 shadow-xs ring-1 ring-zinc-950"
                          : "border-zinc-200/90 text-zinc-600 hover:border-zinc-300 hover:bg-zinc-50/60 hover:text-zinc-950"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between">
                        <div
                          className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors duration-150 ${
                            selected ? "bg-zinc-950 text-white" : "bg-zinc-100 text-zinc-700"
                          }`}
                        >
                          <Icon size={16} strokeWidth={2} absoluteStrokeWidth />
                        </div>
                        {selected && (
                          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-zinc-950 text-white">
                            <Check size={10} strokeWidth={2.5} absoluteStrokeWidth />
                          </span>
                        )}
                      </div>
                      <span className="mt-2.5 text-xs font-semibold text-zinc-950">{label}</span>
                      <span className="text-[10px] text-zinc-500">{subtitle}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Base GPS position */}
            <AddressAutocomplete
              label="Base GPS Position"
              placeholder="Search starting location..."
              value={location}
              onChange={(next) => {
                if (next) onLocationChange(next);
              }}
              presets={ORIGIN_PRESETS}
            />

            {/* Go online immediately switch */}
            <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2.5">
              <div>
                <p className="text-xs font-semibold text-zinc-900">Go online immediately</p>
                <p className="text-[11px] text-zinc-500">
                  Publishes GPS and starts receiving nearby offers
                </p>
              </div>
              <input
                type="checkbox"
                checked={goOnlineImmediately}
                onChange={(e) => setGoOnlineImmediately(e.target.checked)}
                className="h-4 w-4 accent-zinc-950"
              />
            </label>

            <button
              type="submit"
              disabled={isSubmitting || supportedServices.length === 0}
              className="btn-press btn-primary-glow inline-flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 ps-4 pe-3.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              <span>
                {isSubmitting
                  ? "Registering..."
                  : goOnlineImmediately
                    ? "Register & Go Online"
                    : "Register Unit"}
              </span>
              <ArrowRight size={16} strokeWidth={2} absoluteStrokeWidth />
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            {/* Connect by ID */}
            <form onSubmit={handleConnectSubmit} className="space-y-2.5">
              <label
                htmlFor="connect-provider-id"
                className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-zinc-500"
              >
                <KeyRound size={13} strokeWidth={1.75} absoluteStrokeWidth />
                Connect by Provider ID
              </label>
              <div className="flex gap-2">
                <input
                  id="connect-provider-id"
                  type="text"
                  value={providerIdInput}
                  onChange={(e) => setProviderIdInput(e.target.value)}
                  placeholder="Paste provider GUID..."
                  className="min-w-0 flex-1 rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-950 outline-none focus:border-zinc-900"
                />
                <button
                  type="submit"
                  disabled={isSubmitting || !providerIdInput.trim()}
                  className="btn-press rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  Connect
                </button>
              </div>
            </form>

            {/* Recent providers from this browser */}
            {recentProviders.length > 0 && (
              <div>
                <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  Recent on this device
                </p>
                <div className="space-y-2">
                  {recentProviders.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void onConnectById(entry.id)}
                      className="surface-card-interactive btn-press flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-zinc-950">{entry.name}</p>
                        <p className="truncate text-[11px] text-zinc-500">
                          {entry.supportedServices.map((s) => SERVICE_LABELS[s]).join(" · ")}
                        </p>
                      </div>
                      <span className="ml-2 shrink-0 font-mono text-[10px] text-zinc-400">
                        #{entry.id.slice(0, 6)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Live online providers from API */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  Online units right now
                </p>
                <button
                  type="button"
                  onClick={onRefreshOnline}
                  className="btn-press inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                >
                  <RefreshCw size={11} strokeWidth={2} absoluteStrokeWidth />
                  Refresh
                </button>
              </div>

              {onlineProviders.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50/70 px-4 py-6 text-center">
                  <Radio
                    size={18}
                    strokeWidth={1.75}
                    absoluteStrokeWidth
                    className="mx-auto text-zinc-400"
                  />
                  <p className="mt-2 text-xs font-medium text-zinc-700">No online units found</p>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    Register a new unit in the first tab to go online immediately.
                  </p>
                </div>
              ) : (
                <div className="scroll-contain max-h-52 space-y-2 overflow-y-auto pr-0.5">
                  {onlineProviders.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void onConnectById(item.id)}
                      className="surface-card-interactive btn-press flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-zinc-950">{item.name}</p>
                        <p className="truncate text-[11px] text-zinc-500">
                          {item.supportedServices.map((s) => SERVICE_LABELS[s]).join(" · ")}
                        </p>
                      </div>
                      <span
                        className={`ml-2 inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          item.activeRequestId
                            ? "bg-amber-50 text-amber-700"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            item.activeRequestId ? "bg-amber-500" : "bg-emerald-500"
                          }`}
                        />
                        {item.activeRequestId ? "Busy" : "Ready"}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
