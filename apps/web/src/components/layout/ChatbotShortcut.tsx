"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, MessageSquareCode } from "lucide-react";

export function ChatbotShortcut() {
  const pathname = usePathname() ?? "/";
  const [isHovered, setIsHovered] = useState(false);

  // Hide shortcut when already on the dedicated /chat page
  if (pathname === "/chat" || pathname.startsWith("/chat/")) {
    return null;
  }

  return (
    <div
      className="fixed bottom-5 left-5 z-40 flex flex-col items-start"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Compact Hover Preview Tooltip */}
      {isHovered && (
        <div
          role="tooltip"
          className="mb-2.5 w-72 rounded border border-[#2C3036] bg-[#101010]/95 p-3.5 shadow-2xl backdrop-blur-md"
        >
          <div className="flex items-center justify-between border-b border-[#22252A] pb-2">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#DFFF00]" />
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#DFFF00]">
                ProtSynth AI Assistant
              </span>
            </div>
            <span className="font-mono text-[10px] text-zinc-500">MOCK MODE</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-zinc-300">
            Ask about quaternary chain assemblies, binding pockets, secondary structure topology, or compare target proteins.
          </p>
          <div className="mt-2.5 flex items-center justify-between font-mono text-[11px] text-[#00E5FF]">
            <span>Open full-screen console</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
        </div>
      )}

      {/* Floating Trigger Button */}
      <Link
        href="/chat"
        aria-label="Open ProtSynth AI Chat Console"
        onFocus={() => setIsHovered(true)}
        onBlur={() => setIsHovered(false)}
        className="group flex items-center gap-2.5 rounded border border-[#DFFF00]/45 bg-[#0C0C0C]/95 px-3.5 py-2.5 text-xs font-medium text-zinc-100 shadow-lime-glow transition-all hover:border-[#DFFF00] hover:bg-[#141414] hover:text-[#DFFF00]"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded bg-[#DFFF00]/15 text-[#DFFF00] transition-colors group-hover:bg-[#DFFF00] group-hover:text-[#050505]">
          <MessageSquareCode className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <span className="font-medium tracking-wide">AI Protein Chat</span>
      </Link>
    </div>
  );
}
