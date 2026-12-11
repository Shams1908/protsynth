import { ProteinDetailView } from "@/features/proteins/components/ProteinDetailView";

export default async function ProteinDetailRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ProteinDetailView identifier={decodeURIComponent(id)} />;
}
