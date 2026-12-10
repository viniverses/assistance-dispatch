import type { Metadata } from "next";
import { DM_Sans, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-heading",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

const dmSans = DM_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "Assistance Dispatch — Vehicle Roadside Platform",
  description:
    "Real-time vehicle assistance dispatch platform with expanding-radius search, atomic acceptance, and live SignalR tracking.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen font-sans antialiased">
        {children}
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
      </body>
    </html>
  );
}
