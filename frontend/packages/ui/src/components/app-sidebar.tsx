"use client";

import type { ComponentType } from "react";
import { PanelLeft, Truck } from "lucide-react";

import type { HubConnectionState } from "@dispatch/api";

export interface SidebarIconProps {
  size?: number;
  strokeWidth?: number;
  absoluteStrokeWidth?: boolean;
}

export interface SidebarNavItem<TTab extends string> {
  id: TTab;
  label: string;
  icon: ComponentType<SidebarIconProps>;
  badgeCount?: number;
  badgeTone?: "rose" | "indigo" | "emerald";
}

export interface AppSidebarProps<TTab extends string> {
  brandTitle?: string;
  brandIcon?: ComponentType<SidebarIconProps>;
  navItems: SidebarNavItem<TTab>[];
  activeTab: TTab;
  isPanelOpen: boolean;
  connectionState: HubConnectionState;
  apiHealthy: boolean | null;
  onSelectTab: (tab: TTab) => void;
  onTogglePanel: () => void;
}

const BADGE_TONE_CLASSES = {
  rose: "bg-rose-500 text-white",
  indigo: "bg-[#5b50f5] text-white",
  emerald: "bg-emerald-500 text-white",
} as const;

export function AppSidebar<TTab extends string>({
  brandTitle = "Assistance Dispatch",
  brandIcon: BrandIcon = Truck,
  navItems,
  activeTab,
  isPanelOpen,
  connectionState,
  apiHealthy,
  onSelectTab,
  onTogglePanel,
}: AppSidebarProps<TTab>) {
  const isLive = connectionState === "connected" && apiHealthy !== false;
  const statusTooltip =
    apiHealthy === false
      ? "API unreachable"
      : isLive
        ? "Live connected"
        : `Status: ${connectionState}`;

  return (
    /* Concentric radius: p-2 (8px) + inner buttons rounded-xl (12px) = outer rounded-[20px] */
    <aside
      aria-label="Primary sidebar"
      className="surface-floating fixed top-4 left-4 z-30 flex w-[56px] flex-col items-center gap-1.5 rounded-[20px] p-2"
    >
      {/* Brand mark */}
      <div title={brandTitle} className="flex h-10 w-10 items-center justify-center text-zinc-950">
        <BrandIcon size={21} strokeWidth={2} absoluteStrokeWidth />
      </div>

      <span className="h-px w-6 bg-zinc-200/90" aria-hidden="true" />

      {/* Navigation icons with clean side tooltips */}
      <nav className="flex flex-col items-center gap-1 py-0.5">
        {navItems.map((item) => {
          const isActive = activeTab === item.id && isPanelOpen;
          const badgeCount = item.badgeCount ?? 0;
          const badgeTone = item.badgeTone ?? "rose";
          const Icon = item.icon;

          return (
            <button
              key={item.id}
              type="button"
              aria-label={item.label}
              aria-current={isActive ? "page" : undefined}
              onClick={() => onSelectTab(item.id)}
              className={`btn-press group relative flex h-10 w-10 items-center justify-center rounded-xl ${
                isActive
                  ? "bg-zinc-950 text-white shadow-xs"
                  : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950"
              }`}
            >
              <Icon size={19} strokeWidth={1.85} absoluteStrokeWidth />

              {badgeCount > 0 && (
                <span
                  className={`absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold tabular-nums ring-2 ring-white ${BADGE_TONE_CLASSES[badgeTone]}`}
                >
                  {badgeCount}
                </span>
              )}

              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-full ml-3 whitespace-nowrap rounded-lg bg-zinc-950 px-2.5 py-1 text-xs font-medium text-white opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      <span className="h-px w-6 bg-zinc-200/90" aria-hidden="true" />

      {/* Panel toggle */}
      <button
        type="button"
        onClick={onTogglePanel}
        aria-label={isPanelOpen ? "Hide panel" : "Show panel"}
        className="btn-press group relative flex h-10 w-10 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950"
      >
        <PanelLeft size={19} strokeWidth={1.85} absoluteStrokeWidth />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-full ml-3 whitespace-nowrap rounded-lg bg-zinc-950 px-2.5 py-1 text-xs font-medium text-white opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
        >
          {isPanelOpen ? "Hide panel" : "Show panel"}
        </span>
      </button>

      {/* Subtle live status dot */}
      <div
        role="status"
        className="group relative flex h-7 w-10 items-center justify-center"
        aria-label={statusTooltip}
      >
        <span className="relative flex h-2.5 w-2.5">
          {isLive && (
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:animate-none" />
          )}
          <span
            className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
              isLive ? "bg-emerald-500" : apiHealthy === false ? "bg-rose-500" : "bg-amber-400"
            }`}
          />
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-full ml-3 whitespace-nowrap rounded-lg bg-zinc-950 px-2.5 py-1 text-xs font-medium text-white opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100"
        >
          {statusTooltip}
        </span>
      </div>
    </aside>
  );
}
