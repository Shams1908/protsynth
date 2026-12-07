"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Box,
  CheckSquare,
  Dna,
  FileSearch,
  GitCompare,
  Layers,
  MessageSquare,
  Settings,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Research Dashboard", icon: Activity },
  { href: "/proteins", label: "Protein Explorer", icon: Dna },
  { href: "/structures", label: "3D Structure Lab", icon: Box },
  { href: "/evidence", label: "Evidence Explorer", icon: FileSearch },
  { href: "/comparisons", label: "Cross-Protein Compare", icon: GitCompare },
  { href: "/copilot", label: "Agnes Copilot", icon: MessageSquare },
  { href: "/review", label: "Human Review", icon: CheckSquare },
  { href: "/batch", label: "Batch Research", icon: Layers },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="flex h-14 items-center border-b border-slate-200 px-5">
        <Link href="/dashboard" className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-xs font-bold text-white">
            PS
          </span>
          <div>
            <span className="block text-sm font-semibold tracking-tight text-slate-900">
              ProtSynth
            </span>
            <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-500">
              Structural Intelligence
            </span>
          </div>
        </Link>
      </div>

      <nav className="flex-1 space-y-1 p-3" aria-label="Primary Navigation">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const isActive = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-4 text-xs text-slate-500">
        <p className="font-medium text-slate-700">Evidence-First Mode</p>
        <p className="mt-0.5">Provenance & verification enforced.</p>
      </div>
    </aside>
  );
}
