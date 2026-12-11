import { redirect } from "next/navigation";

/**
 * Compatibility redirect for the legacy `/proteins/[proteinId]` detail path.
 *
 * The canonical, UUID-based protein detail route is `/protein/[id]`.
 */
export default async function LegacyProteinDetailPage({
  params,
}: {
  params: Promise<{ proteinId: string }>;
}) {
  const { proteinId } = await params;
  redirect(`/protein/${encodeURIComponent(proteinId)}`);
}