import type { ReactNode } from "react";

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  emptyMessage?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyMessage = "No records available.",
}: DataTableProps<T>) {
  if (rows.length === 0) {
    return (
      <div className="rounded border border-dashed border-[#2A2D34] bg-[#0B0B0B] px-4 py-8 text-center text-sm text-zinc-400">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded border border-[#24262B]">
      <table className="min-w-full divide-y divide-[#222429] text-left text-sm">
        <thead className="bg-[#0B0B0B] font-mono text-[11px] font-medium uppercase tracking-wider text-zinc-400">
          <tr>
            {columns.map((col) => (
              <th key={col.key} className="px-4 py-3">
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#1A1C20] bg-[#101010]">
          {rows.map((row) => (
            <tr key={rowKey(row)} className="transition-colors hover:bg-[#16171A]">
              {columns.map((col) => (
                <td key={col.key} className="whitespace-nowrap px-4 py-3 text-zinc-200">
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
