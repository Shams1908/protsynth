interface ErrorStateProps {
  title?: string;
  message: string;
}

export function ErrorState({ title = "Unable to load data", message }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="rounded border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-sm text-rose-200"
    >
      <p className="font-semibold text-rose-100">{title}</p>
      <p className="mt-1 text-xs text-rose-300">{message}</p>
    </div>
  );
}
