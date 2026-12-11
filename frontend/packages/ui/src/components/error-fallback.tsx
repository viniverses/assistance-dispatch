"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";

export interface ErrorFallbackProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export function ErrorFallback({ error, reset }: ErrorFallbackProps) {
  const isWebGlError =
    /webgl|gpu|context/i.test(error.message) || error.name === "GPUInitializationError";

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-zinc-50 p-6">
      <div className="surface-floating max-w-md rounded-3xl p-7 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 ring-1 ring-rose-200/80">
          <AlertTriangle size={22} strokeWidth={2} absoluteStrokeWidth />
        </div>
        <h1 className="mt-4 text-lg font-bold tracking-tight text-zinc-950">
          {isWebGlError ? "Interactive map unavailable" : "Something went wrong"}
        </h1>
        <p className="mt-1.5 text-sm text-zinc-600">
          {isWebGlError
            ? "Your browser could not initialize WebGL2 required for the live dispatch map. Enable hardware acceleration or try another browser."
            : error.message || "An unexpected error occurred while rendering the dashboard."}
        </p>
        <button
          type="button"
          onClick={reset}
          className="btn-press btn-primary-glow mt-5 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white"
        >
          <RotateCcw size={15} strokeWidth={2} absoluteStrokeWidth />
          Try again
        </button>
      </div>
    </div>
  );
}
