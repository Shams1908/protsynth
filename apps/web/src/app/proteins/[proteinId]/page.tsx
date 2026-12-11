import { ProteinDetailLayout } from "@/components/protein/ProteinDetailLayout";
import { DEMO_PROTEIN_CATALOG, findProteinById } from "@/data/mock-proteins";

export default async function LegacyProteinDetailPage({
  params,
}: {
  params: Promise<{ proteinId: string }>;
}) {
  const { proteinId } = await params;
  const decodedId = decodeURIComponent(proteinId);
  const matched = findProteinById(decodedId);

  const protein = matched ?? DEMO_PROTEIN_CATALOG[0]!;
  const isFallback = !matched;

  return (
    <ProteinDetailLayout
      protein={protein}
      isFallbackRecord={isFallback}
      requestedId={decodedId}
    />
  );
}
