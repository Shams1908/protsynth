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
    id: "home",
    module: "ProtSynth 3D Workstation & MVP Dashboard",
    route: "/",
    status: "Active",
    notes: "Split scrollable MVP dashboard + locked multi-chain Mol* 3D viewer",
  },
  {
    id: "proteins",
    module: "Protein Explorer & Construct Registry",
    route: "/explore",
    status: "Active (Demo)",
    notes: "Ready for /api/v1/proteins and UniProt ingestion pipelines",
  },
  {
    id: "structures",
    module: "3D Structure Laboratory",
    route: "/structures",
    status: "Mol* Ready",
    notes: "Isolated Mol* viewport boundary (experimental vs predicted)",
  },
  {
    id: "chat",
    module: "AI Protein Research Chat",
    route: "/chat",
    status: "Mock Preview",
    notes: "Prepared for Agnes 3.0 Flash provider abstraction",
  },
  {
    id: "evidence",
    module: "Experimental Evidence Explorer",
    route: "/evidence",
    status: "Initialized",
    notes: "Claim provenance, confidence, and verification_status separated",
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
      <Link href={row.route} className="font-medium text-zinc-100 hover:text-[#DFFF00]">
        {row.module}
      </Link>
    ),
  },
  {
    key: "status",
    header: "Status",
    render: (row) => (
      <span className="rounded border border-[#DFFF00]/35 bg-[#DFFF00]/10 px-2.5 py-0.5 font-mono text-xs font-medium text-[#DFFF00]">
        {row.status}
      </span>
    ),
  },
  {
    key: "notes",
    header: "Architecture Notes",
    render: (row) => <span className="text-zinc-400">{row.notes}</span>,
  },
];

export default function DashboardPage() {
  return (
    <div className="space-y-6 pb-12">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-white">
          Backend & Platform Module Status
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Evidence-driven protein construct and structural intelligence architecture overview.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Indexed DB Proteins" subtitle="Arbitrary target repository">
          <p className="font-mono text-2xl font-semibold text-white">0</p>
          <p className="mt-1 text-xs text-zinc-400">Awaiting live PostgreSQL ingestion</p>
        </Card>
        <Card title="Constructs & Structures" subtitle="Experimental prioritized over predicted">
          <p className="font-mono text-2xl font-semibold text-white">0</p>
          <p className="mt-1 text-xs text-zinc-400">Ready for UniProt / RCSB / AlphaFold sync</p>
        </Card>
        <Card title="Pending Human Reviews" subtitle="Claim verification queue">
          <p className="font-mono text-2xl font-semibold text-white">0</p>
          <p className="mt-1 text-xs text-zinc-400">Conflicting publications preserved</p>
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
