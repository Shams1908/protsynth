"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Settings, Sparkles } from "lucide-react";

interface NavItem {
  href: string;
  label: string;
  matchPrefixes?: string[];
}

const PRIMARY_NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Home" },
  { href: "/dashboard", label: "Dashboard" },
  {
    href: "/explore",
    label: "Explore",
    matchPrefixes: ["/explore", "/protein", "/proteins", "/structures"],
  },
  {
    href: "/chat",
    label: "Chat",
    matchPrefixes: ["/chat", "/copilot"],
  },
  {
    href: "/analytics",
    label: "Analytics",
    matchPrefixes: ["/analytics", "/evidence", "/comparisons", "/review", "/batch"],
  },
  {
    href: "/dossiers",
    label: "Dossiers",
    matchPrefixes: ["/dossiers"],
  },
  { href: "/about", label: "About" },
] as const;

export function Navbar() {
  const pathname = usePathname() ?? "/";

  const isNavActive = (item: NavItem): boolean => {
    if (item.href === "/") {
      return pathname === "/";
    }
    if (item.matchPrefixes) {
      return item.matchPrefixes.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
      );
    }
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  return (
    <header
      className="fixed inset-x-0 top-0 z-50 flex h-14 items-center justify-between border-b border-[#26292E] bg-[#050505]/95 px-5 backdrop-blur-md"
      role="banner"
    >
      {/* Top-Left: Logo & ProtSynth Branding */}
      <div className="flex items-center gap-3">
        <Link
          href="/"
          className="group flex items-center gap-2.5 focus:outline-none"
          aria-label="ProtSynth Home"
        >
          <span className="relative flex h-8 w-8 items-center justify-center rounded border border-[#DFFF00]/45 bg-[#101010] font-mono text-xs font-bold tracking-tighter text-[#DFFF00] shadow-lime-glow-sm transition-colors group-hover:border-[#DFFF00] group-hover:bg-[#DFFF00]/10">
            PS
          </span>
          <div className="flex flex-col">
            <span className="text-sm font-semibold tracking-tight text-white">
              ProtSynth
            </span>
            <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-zinc-400">
              Structural Intelligence
            </span>
          </div>
        </Link>
      </div>

      {/* Center: Primary Workstation Navigation */}
      <nav
        className="flex items-center gap-1 sm:gap-2"
        aria-label="Primary Navigation"
      >
        {PRIMARY_NAV_ITEMS.map((item) => {
          const active = isNavActive(item);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`relative rounded px-3 py-1.5 text-xs font-medium tracking-wide transition-colors sm:px-3.5 sm:text-sm ${
                active
                  ? "text-[#DFFF00]"
                  : "text-zinc-400 hover:bg-[#121212] hover:text-zinc-100"
              }`}
            >
              {item.label}
              {active && (
                <span
                  className="absolute inset-x-2 -bottom-[11px] h-[2px] bg-[#DFFF00] shadow-lime-glow-sm"
                  aria-hidden="true"
                />
              )}
            </Link>
          );
        })}
      </nav>

      {/* Top-Right: Status & Profile / Settings */}
      <div className="flex items-center gap-2.5">
        <Link
          href="/chat"
          className="hidden items-center gap-1.5 rounded border border-[#24262B] bg-[#101010] px-2.5 py-1 font-mono text-[11px] text-zinc-300 transition-colors hover:border-[#DFFF00]/40 hover:text-[#DFFF00] md:inline-flex"
        >
          <Sparkles className="h-3 w-3 text-[#DFFF00]" aria-hidden="true" />
          <span>AI Ready</span>
        </Link>

        <Link
          href="/settings"
          aria-label="Workspace Settings & Profile"
          title="Settings & Workspace Configuration"
          className={`flex h-8 w-8 items-center justify-center rounded border transition-colors ${
            pathname.startsWith("/settings")
              ? "border-[#DFFF00]/60 bg-[#DFFF00]/10 text-[#DFFF00]"
              : "border-[#26292E] bg-[#101010] text-zinc-400 hover:border-zinc-500 hover:text-white"
          }`}
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </header>
  );
}
