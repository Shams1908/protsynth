import type { ReactNode } from "react";

interface CardProps {
  title?: string;
  subtitle?: string;
  children: ReactNode;
  className?: string;
  badge?: string;
}

export function Card({ title, subtitle, children, className = "", badge }: CardProps) {
  return (
    <section
      className={`rounded border border-[#24262B] bg-[#101010]/90 p-5 backdrop-blur-sm ${className}`}
    >
      {(title || subtitle || badge) && (
        <header className="mb-4 flex items-start justify-between gap-3 border-b border-[#1E2024] pb-3">
          <div>
            {title && <h2 className="text-sm font-semibold tracking-wide text-zinc-100">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-zinc-400">{subtitle}</p>}
          </div>
          {badge && (
            <span className="shrink-0 rounded border border-[#DFFF00]/30 bg-[#DFFF00]/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#DFFF00]">
              {badge}
            </span>
          )}
        </header>
      )}
      {children}
    </section>
  );
}
