"use client";

import { Toaster } from "sonner";

export function AppToaster() {
  return (
    <Toaster
      position="top-center"
      toastOptions={{
        classNames: {
          toast:
            "!rounded-2xl !border !border-transparent !bg-white/95 !backdrop-blur-md !text-zinc-950 !shadow-[0_0_0_1px_oklch(0_0_0/0.06),0_4px_12px_-2px_oklch(0_0_0/0.08),0_12px_28px_-6px_oklch(0_0_0/0.06)] !px-4 !py-3",
          title: "!text-sm !font-semibold !text-zinc-950",
          description: "!text-xs !text-zinc-500",
        },
      }}
    />
  );
}
