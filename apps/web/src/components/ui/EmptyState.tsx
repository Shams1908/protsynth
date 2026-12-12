interface EmptyStateProps {
  title: string;
  description: string;
  badge?: string;
}

export function EmptyState({ title, description, badge }: EmptyStateProps) {
  return (
    <div className="rounded border border-dashed border-[#2B2E35] bg-[#101010]/80 px-6 py-10 text-center">
      {badge && (
        <span className="mb-2.5 inline-block rounded border border-[#DFFF00]/35 bg-[#DFFF00]/10 px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[#DFFF00]">
          {badge}
        </span>
      )}
      <h3 className="text-sm font-semibold text-zinc-100">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-zinc-400">{description}</p>
    </div>
  );
}
