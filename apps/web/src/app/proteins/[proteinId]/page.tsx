import { ProteinDetailView } from "@/features/proteins/components/ProteinDetailView";

export default async function LegacyProteinDetailPage({
  params,
}: {
  params: Promise<{ proteinId: string }>;
}) {
  const { proteinId } = await params;
  return <ProteinDetailView identifier={decodeURIComponent(proteinId)} />;
}
