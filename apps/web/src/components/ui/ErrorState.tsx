interface ErrorStateProps {
  title?: string;
  message: string;
}

export function ErrorState({ title = "Unable to load data", message }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
    >
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-xs text-red-700">{message}</p>
    </div>
  );
}
