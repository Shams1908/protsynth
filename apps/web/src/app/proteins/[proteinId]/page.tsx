import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";

export default async function ProteinDetailPage({
  params,
}: {
  params: Promise<{ proteinId: string }>;
}) {
  const { proteinId } = await params;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          Protein Target: {proteinId}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Sequence annotations, experimental constructs, 3D structures, and residue mappings.
        </p>
      </div>

      <Card title="Target Record" subtitle="Backed by GET /api/v1/proteins/{protein_id}">
        <EmptyState
          badge="Awaiting Ingestion"
          title={`No persisted record loaded for ${proteinId}`}
          description="Connect the UniProt, RCSB PDB, and AlphaFold DB ingestion pipelines to populate this protein view."
        />
      </Card>
    </div>
  );
}
