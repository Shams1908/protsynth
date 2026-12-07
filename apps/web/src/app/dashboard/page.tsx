import Link from "next/link";

import { Card } from "@/components/ui/Card";
import { DataTable, type Column } from "@/components/ui/DataTable";

interface ModuleStatusRow {
  id: string;
  module: string;
  route: string;
  status: string;
  notes: string;
}

const MODULE_ROWS: ModuleStatusRow[] = [
  {
    id: "proteins",
    module: "Protein Explorer & Construct Registry",
    route: "/proteins",
    status: "Initialized",
    notes: "Backed by /api/v1/proteins and domain models",
  },
  {
    id: "structures",
    module: "3D Structure Laboratory",
    route: "/structures",
    status: "Boundary Ready",
    notes: "Isolated Mol* viewport boundary (experimental vs predicted)",
  },
  {
    id: "evidence",
    module: "Experimental Evidence Explorer",
    route: "/evidence",
    status: "Initialized",
    notes: "Claim provenance, confidence, and verification_status separated",
  },
  {
    id: "copilot",
    module: "Agnes Research Copilot",
    route: "/copilot",
    status: "Mock Provider",
    notes: "Agnes 3.0 Flash provider abstraction; evidence-grounded only",
  },
  {
    id: "review",
    module: "Human Review & Verification",
    route: "/review",
    status: "Initialized",
    notes: "ReviewRecord audit trail schema ready",
  },
];

const columns: Column<ModuleStatusRow>[] = [
  {
    key: "module",
    header: "Module",
    render: (row) => (
      <Link href={row.route} className="font-medium text-slate-900 hover:underline">
        {row.module}
      </Link>
    ),
  },
  {
    key: "status",
    header: "Status",
    render: (row) => (
      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
        {row.status}
      </span>
    ),
  },
  {
    key: "notes",
    header: "Architecture Notes",
    render: (row) => <span className="text-slate-600">{row.notes}</span>,
  },
];

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Research Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">
          Evidence-driven protein construct and structural intelligence platform.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Indexed Proteins" subtitle="Arbitrary target repository">
          <p className="text-2xl font-semibold text-slate-900">0</p>
          <p className="mt-1 text-xs text-slate-500">No fabricated placeholder records</p>
        </Card>
        <Card title="Constructs & Structures" subtitle="Experimental prioritized over predicted">
          <p className="text-2xl font-semibold text-slate-900">0</p>
          <p className="mt-1 text-xs text-slate-500">Ready for UniProt / RCSB / AlphaFold sync</p>
        </Card>
        <Card title="Pending Human Reviews" subtitle="Claim verification queue">
          <p className="text-2xl font-semibold text-slate-900">0</p>
          <p className="mt-1 text-xs text-slate-500">Conflicting publications preserved</p>
        </Card>
      </div>

      <Card
        title="Platform Modules"
        subtitle="Foundation status across ProtSynth product boundaries"
      >
        <DataTable columns={columns} rows={MODULE_ROWS} rowKey={(row) => row.id} />
      </Card>
    </div>
  );
}
