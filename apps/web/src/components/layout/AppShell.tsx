"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

import { ChatbotShortcut } from "@/components/layout/ChatbotShortcut";
import { Navbar } from "@/components/layout/Navbar";

/**
 * Global ProtSynth workstation application shell.
 *
 * Enforces the locked viewport rule on full-screen workstation routes (`/`, `/chat`, `/protein/[id]`, `/proteins/[proteinId]`):
 * - Fixed 56px (`h-14`) top navigation bar that never scrolls away.
 * - Locked desktop viewport (`lg:h-screen lg:overflow-hidden`) on `/` so ONLY the left MVP dashboard scrolls.
 * - Standard scrollable container for auxiliary pages (`/explore`, `/analytics`, `/about`, `/dashboard`, etc.).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";

  const isViewportLockedWorkstation =
    pathname === "/" ||
    pathname === "/chat" ||
    pathname.startsWith("/protein/") ||
    pathname.startsWith("/proteins/");

  return (
    <div
      className={`flex flex-col bg-[#050505] text-zinc-100 ${
        isViewportLockedWorkstation
          ? "min-h-screen lg:h-screen lg:overflow-hidden"
          : "min-h-screen"
      }`}
    >
      <Navbar />

      <main
        className={`flex-1 pt-14 ${
          isViewportLockedWorkstation
            ? "flex min-h-0 flex-col lg:h-full lg:overflow-hidden"
            : "mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8"
        }`}
      >
        {children}
      </main>

      <ChatbotShortcut />
    </div>
  );
}
