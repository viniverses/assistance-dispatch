"use client";

import { useState } from "react";
import { Check, Copy, Link2, LocateFixed, LogOut, Phone, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { type ProviderDto, SERVICE_LABELS } from "@dispatch/api";
import { AddressAutocomplete, ORIGIN_PRESETS, type SelectedAddress } from "@dispatch/ui";

interface ProviderProfilePanelProps {
  provider: ProviderDto;
  location: SelectedAddress;
  canSendLocation: boolean;
  isSyncingGps: boolean;
  isLocatingBrowser: boolean;
  onSelectLocation: (address: SelectedAddress) => void;
  onUseBrowserGps: () => void;
  onSyncGpsNow: () => void;
  onSwitchProvider: () => void;
}

export function ProviderProfilePanel({
  provider,
  location,
  canSendLocation,
  isSyncingGps,
  isLocatingBrowser,
  onSelectLocation,
  onUseBrowserGps,
  onSyncGpsNow,
  onSwitchProvider,
}: ProviderProfilePanelProps) {
  const [copiedKey, setCopiedKey] = useState<"id" | "link" | null>(null);

  async function copyText(text: string, key: "id" | "link", label: string) {
    if (!navigator.clipboard?.writeText) {
      toast.error("Clipboard unavailable in this browser.");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(`${label} copied`);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      toast.error(`Failed to copy ${label.toLowerCase()}.`);
    }
  }

  const directTabUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}${window.location.pathname}?providerId=${provider.id}`
      : `?providerId=${provider.id}`;

  return (
    <div className="surface-floating enter-surface space-y-5 rounded-3xl p-5">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Unit Settings & GPS
        </p>
        <h2 className="mt-0.5 text-xl font-bold tracking-tight text-zinc-950">{provider.name}</h2>
        {provider.phoneNumber && (
          <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-zinc-500">
            <Phone size={12} strokeWidth={2} absoluteStrokeWidth />
            {provider.phoneNumber}
          </p>
        )}
      </div>

      {/* Capabilities + Copyable Provider ID */}
      <div className="space-y-3 rounded-2xl border border-zinc-200/80 bg-white/85 p-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            Enabled Services
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {provider.supportedServices.map((service) => (
              <span
                key={service}
                className="rounded-lg bg-zinc-950 px-2.5 py-1 text-xs font-medium text-white"
              >
                {SERVICE_LABELS[service]}
              </span>
            ))}
          </div>
        </div>

        <div className="border-t border-zinc-100 pt-3">
          <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            Provider ID
          </p>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <code className="truncate rounded-lg bg-zinc-100 px-2 py-1 font-mono text-[11px] text-zinc-700">
              {provider.id}
            </code>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => void copyText(provider.id, "id", "Provider ID")}
                aria-label="Copy provider ID"
                className="btn-press flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950"
              >
                {copiedKey === "id" ? (
                  <Check
                    size={13}
                    strokeWidth={2}
                    absoluteStrokeWidth
                    className="text-emerald-600"
                  />
                ) : (
                  <Copy size={13} strokeWidth={1.75} absoluteStrokeWidth />
                )}
              </button>
              <button
                type="button"
                onClick={() => void copyText(directTabUrl, "link", "Direct unit URL")}
                title="Copy multi-tab session URL"
                aria-label="Copy direct unit URL"
                className="btn-press flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950"
              >
                {copiedKey === "link" ? (
                  <Check
                    size={13}
                    strokeWidth={2}
                    absoluteStrokeWidth
                    className="text-emerald-600"
                  />
                ) : (
                  <Link2 size={13} strokeWidth={1.75} absoluteStrokeWidth />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* GPS Position & Heartbeat Controls (RF-11) */}
      <div className="space-y-3 rounded-2xl border border-zinc-200/80 bg-white/85 p-4">
        <AddressAutocomplete
          label="Live GPS Location"
          placeholder="Move unit to address..."
          value={location}
          onChange={(next) => {
            if (next) onSelectLocation(next);
          }}
          presets={ORIGIN_PRESETS}
        />

        <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-zinc-500">
          <span>
            {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}
          </span>
          <span>Draggable pin</span>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            disabled={isLocatingBrowser}
            onClick={onUseBrowserGps}
            className="btn-press inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white py-2 ps-2.5 pe-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
          >
            <LocateFixed size={13} strokeWidth={2} absoluteStrokeWidth />
            {isLocatingBrowser ? "Locating..." : "Use My GPS"}
          </button>

          <button
            type="button"
            disabled={!canSendLocation || isSyncingGps}
            onClick={onSyncGpsNow}
            className="btn-press inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-950 py-2 ps-2.5 pe-3 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            <RefreshCw
              size={13}
              strokeWidth={2}
              absoluteStrokeWidth
              className={isSyncingGps ? "animate-spin" : ""}
            />
            Ping GPS
          </button>
        </div>
      </div>

      {/* Switch Unit */}
      <button
        type="button"
        onClick={onSwitchProvider}
        className="btn-press inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-zinc-200 bg-white py-3 text-xs font-semibold text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950"
      >
        <LogOut size={14} strokeWidth={2} absoluteStrokeWidth />
        Switch or Register Another Unit
      </button>
    </div>
  );
}
