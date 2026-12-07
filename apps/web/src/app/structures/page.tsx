import { Card } from "@/components/ui/Card";
import { MolstarViewport } from "@/features/structure-viewer/MolstarViewport";

export default function StructuresPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          3D Structure Laboratory
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Experimental structures (RCSB PDB) are prioritized over predicted structures (AlphaFold
          DB) and always labeled explicitly.
        </p>
      </div>

      <Card title="Mol* Interactive Viewport" subtitle="Isolated in features/structure-viewer/">
        <MolstarViewport structureType="unknown" />
      </Card>
    </div>
  );
}
