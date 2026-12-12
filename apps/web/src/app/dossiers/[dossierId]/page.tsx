import { DossierDetailView } from "@/features/dossiers/components/DossierDetailView";

export default async function DossierDetailPage({
  params,
}: {
  params: Promise<{ dossierId: string }>;
}) {
  const { dossierId } = await params;
  return <DossierDetailView dossierId={decodeURIComponent(dossierId)} />;
}
