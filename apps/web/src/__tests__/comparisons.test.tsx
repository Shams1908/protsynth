import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import ComparisonsPage from "@/app/comparisons/page";
import { ApiClientError } from "@/services/api-client";
import type { Protein, SequenceComparison } from "@/types/api";

const mocks = vi.hoisted(() => ({
  listProteins: vi.fn(),
  compareSequences: vi.fn(),
  listComparisons: vi.fn(),
  getComparison: vi.fn(),
}));

vi.mock("@/services/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/api-client")>();
  return { ...actual, apiClient: mocks };
});

function makeProtein(id: string, accession: string): Protein {
  return {
    id,
    accession,
    name: `Protein ${accession}`,
    organism: "Homo sapiens",
    sequence: "ACDEFGHIKL",
    sequence_length: 10,
    gene_names: [],
    annotations: {},
    source: "uniprot",
    sequence_checksum: "checksum",
    retrieved_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

function makeComparison(overrides: Partial<SequenceComparison> = {}): SequenceComparison {
  return {
    id: "comparison-1",
    query: {
      protein_id: "protein-1",
      accession: "P1",
      sequence_checksum: "aaaa",
      sequence_length: 4,
      coordinate_system: "uniprot_canonical",
    },
    target: {
      protein_id: "protein-2",
      accession: "P2",
      sequence_checksum: "bbbb",
      sequence_length: 4,
      coordinate_system: "uniprot_canonical",
    },
    query_length: 4,
    target_length: 4,
    aligned_length: 4,
    identity: 0.75,
    coverage: 1,
    differences: [
      {
        type: "substitution",
        query_start: 3,
        query_end: 3,
        target_start: 3,
        target_end: 3,
        query_residues: "D",
        target_residues: "V",
        query_coordinate_system: "uniprot_canonical",
        target_coordinate_system: "uniprot_canonical",
      },
    ],
    alignment_blocks: [{ query_start: 1, query_end: 4, target_start: 1, target_end: 4 }],
    aligned_query: "ACDE",
    aligned_target: "ACVE",
    method: "biopython_pairwise",
    algorithm: "biopython_pairwise",
    algorithm_version: "1",
    alignment_config: {},
    provenance: {},
    created_at: "2026-01-02T00:00:00Z",
    ...overrides,
  };
}

const proteinPage = {
  items: [makeProtein("protein-1", "P1"), makeProtein("protein-2", "P2")],
  total: 2,
  limit: 100,
  offset: 0,
};

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.listComparisons.mockResolvedValue({ items: [], total: 0, limit: 10, offset: 0 });
});

describe("BL-12 sequence comparison", () => {
  it("runs a comparison between two persisted proteins", async () => {
    mocks.listProteins.mockResolvedValue(proteinPage);
    mocks.compareSequences.mockResolvedValue(makeComparison());

    render(<ComparisonsPage />);

    expect(await screen.findByLabelText("Select reference protein")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /run comparison/i }));

    expect(await screen.findByText("75.0%")).toBeInTheDocument();
    expect(mocks.compareSequences).toHaveBeenCalledWith({
      query_protein_id: "protein-1",
      target_protein_id: "protein-2",
    });
    // Differences are labelled with text, not colour alone.
    expect(screen.getByText("SUB")).toBeInTheDocument();
    expect(screen.getByText(/Query: D · Target: V/)).toBeInTheDocument();
    expect(screen.getByText(/Aligned sequences/i)).toBeInTheDocument();
  });

  it("shows an honest empty state with no persisted proteins", async () => {
    mocks.listProteins.mockResolvedValue({ items: [], total: 0, limit: 100, offset: 0 });
    render(<ComparisonsPage />);
    expect(
      await screen.findByText(/Ingest two proteins before comparing sequences/i)
    ).toBeInTheDocument();
    expect(mocks.compareSequences).not.toHaveBeenCalled();
  });

  it("shows an error and retries when proteins fail to load", async () => {
    mocks.listProteins
      .mockRejectedValueOnce(new ApiClientError(503, "HTTP_ERROR", "Registry unavailable"))
      .mockResolvedValueOnce(proteinPage);

    render(<ComparisonsPage />);

    expect(await screen.findByText("Registry unavailable")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByLabelText("Select reference protein")).toBeInTheDocument();
  });

  it("disables the run action when the same protein is selected twice", async () => {
    mocks.listProteins.mockResolvedValue({
      items: [makeProtein("protein-1", "P1")],
      total: 1,
      limit: 100,
      offset: 0,
    });

    render(<ComparisonsPage />);

    const runButton = await screen.findByRole("button", { name: /run comparison/i });
    await waitFor(() => expect(runButton).toBeDisabled());
    expect(screen.getByText(/Select two different proteins/i)).toBeInTheDocument();
  });

  it("loads a comparison from persisted history", async () => {
    mocks.listProteins.mockResolvedValue(proteinPage);
    mocks.listComparisons.mockResolvedValue({
      items: [makeComparison()],
      total: 1,
      limit: 10,
      offset: 0,
    });
    mocks.getComparison.mockResolvedValue(makeComparison());

    render(<ComparisonsPage />);

    const historyButton = await screen.findByText(/P1 ↔ P2/);
    fireEvent.click(historyButton);
    await waitFor(() => expect(mocks.getComparison).toHaveBeenCalledWith("comparison-1"));
    expect(await screen.findByText("75.0%")).toBeInTheDocument();
  });
});