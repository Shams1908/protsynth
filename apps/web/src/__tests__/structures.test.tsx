import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import StructuresPage from "@/app/structures/page";
import { ApiClientError } from "@/services/api-client";
import type { Protein, Structure, StructureCoordinates } from "@/types/api";

const viewer = vi.hoisted(() => ({
  protein: null as { pdbId?: string } | null,
  loadCoordinates: null as null | (() => Promise<{ pdbText: string; sourceLabel: string }>),
}));

vi.mock("@/features/structure-viewer/ProteinViewer", () => ({
  ProteinViewer: (props: {
    protein: { pdbId: string };
    loadCoordinates?: () => Promise<{ pdbText: string; sourceLabel: string }>;
  }) => {
    viewer.protein = props.protein;
    viewer.loadCoordinates = props.loadCoordinates ?? null;
    return <div data-testid="viewer-stub">{props.protein.pdbId}</div>;
  },
}));

const mocks = vi.hoisted(() => ({
  listProteins: vi.fn(),
  searchProteins: vi.fn(),
  getProtein: vi.fn(),
  ingestProtein: vi.fn(),
  listDossiers: vi.fn(),
  getDossier: vi.fn(),
  listEvidence: vi.fn(),
  getEvidence: vi.fn(),
  listStructures: vi.fn(),
  getStructureCoordinates: vi.fn(),
}));

vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return { ...actual, apiClient: mocks };
});

const VALID_PDB =
  "ATOM      1  CA  ALA A   1      11.104  13.207   2.100  1.00 20.00           C\nEND\n";

function makeProtein(overrides: Partial<Protein> = {}): Protein {
  return {
    id: "protein-1",
    accession: "P69905",
    name: "Hemoglobin subunit alpha",
    organism: "Homo sapiens",
    sequence: "MVLSPADKTN",
    sequence_length: 10,
    gene_names: ["HBA1"],
    annotations: {},
    source: "uniprot",
    sequence_checksum: "checksum",
    retrieved_at: "2026-01-01T00:00:00Z",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-02T00:00:00Z",
    ...overrides,
  };
}

function makeStructure(overrides: Partial<Structure> = {}): Structure {
  return {
    id: "struct-1",
    protein_id: "protein-1",
    construct_id: null,
    pdb_id: "4HHB",
    structure_type: "experimental",
    experimental_method: "X-RAY DIFFRACTION",
    resolution: 1.74,
    source: "rcsb",
    chain_id: null,
    sequence_coverage: null,
    structure_url: null,
    provenance: { source_name: "rcsb" },
    ...overrides,
  };
}

function makeCoordinates(overrides: Partial<StructureCoordinates> = {}): StructureCoordinates {
  return {
    structure_id: "struct-1",
    protein_id: "protein-1",
    pdb_id: "4HHB",
    format: "pdb",
    coordinates: VALID_PDB,
    source: "rcsb",
    source_url: "https://files.rcsb.org/download/4HHB.pdb",
    retrieved_at: "2026-01-01T00:00:00Z",
    provenance: null,
    ...overrides,
  };
}

function proteinPage() {
  return { items: [makeProtein()], total: 1, limit: 100, offset: 0 };
}

function structurePage(items: Structure[] = [makeStructure()]) {
  return { items, total: items.length, limit: 100, offset: 0 };
}

beforeEach(() => {
  window.history.replaceState({}, "", "/");
  Object.values(mocks).forEach((mock) => mock.mockReset());
  viewer.protein = null;
  viewer.loadCoordinates = null;
  vi.unstubAllGlobals();
});

describe("Backend-mediated structure retrieval (BL-10)", () => {
  it("loads persisted structures and supplies API coordinates to the viewer", async () => {
    mocks.listProteins.mockResolvedValue(proteinPage());
    mocks.listStructures.mockResolvedValue(structurePage());
    mocks.getStructureCoordinates.mockResolvedValue(makeCoordinates());
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    render(<StructuresPage />);

    expect(await screen.findByTestId("viewer-stub")).toBeInTheDocument();
    expect(mocks.listStructures).toHaveBeenCalledWith(
      "protein-1",
      100,
      0,
      expect.anything()
    );
    expect(viewer.protein?.pdbId).toBe("4HHB");
    expect(viewer.loadCoordinates).toBeTruthy();

    const result = await viewer.loadCoordinates!();
    expect(mocks.getStructureCoordinates).toHaveBeenCalledWith("struct-1", undefined);
    expect(result.pdbText).toBe(VALID_PDB);
    expect(result.sourceLabel).toContain("rcsb");

    // The browser must never fetch RCSB coordinates directly.
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shows a loading state while structures are fetched", async () => {
    mocks.listProteins.mockResolvedValue(proteinPage());
    let resolveStructures:
      | ((value: ReturnType<typeof structurePage>) => void)
      | undefined;
    mocks.listStructures.mockReturnValue(
      new Promise((resolve) => {
        resolveStructures = resolve;
      })
    );

    render(<StructuresPage />);

    await screen.findByLabelText("Select protein");
    await waitFor(() =>
      expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument()
    );

    await act(async () => {
      resolveStructures?.(structurePage());
    });
    expect(await screen.findByTestId("viewer-stub")).toBeInTheDocument();
  });

  it("shows an honest empty state when no structures are persisted", async () => {
    mocks.listProteins.mockResolvedValue(proteinPage());
    mocks.listStructures.mockResolvedValue(structurePage([]));

    render(<StructuresPage />);

    expect(
      await screen.findByText(/No persisted structures for this protein/i)
    ).toBeInTheDocument();
  });

  it("shows an error and retries the structure list", async () => {
    mocks.listProteins.mockResolvedValue(proteinPage());
    mocks.listStructures
      .mockRejectedValueOnce(new ApiClientError(502, "HTTP_ERROR", "Structures unavailable"))
      .mockResolvedValueOnce(structurePage());

    render(<StructuresPage />);

    expect(await screen.findByText("Structures unavailable")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByTestId("viewer-stub")).toBeInTheDocument();
  });

  it("does not render the viewer when a structure has no PDB identifier", async () => {
    mocks.listProteins.mockResolvedValue(proteinPage());
    mocks.listStructures.mockResolvedValue(structurePage([makeStructure({ pdb_id: null })]));

    render(<StructuresPage />);

    expect(await screen.findByText(/No coordinates available/i)).toBeInTheDocument();
    expect(screen.queryByTestId("viewer-stub")).not.toBeInTheDocument();
  });

  it("uses a protein_id query parameter to scope structures", async () => {
    window.history.replaceState({}, "", "/structures?protein_id=protein-7");
    mocks.listProteins.mockResolvedValue(proteinPage());
    mocks.listStructures.mockResolvedValue(
      structurePage([makeStructure({ protein_id: "protein-7" })])
    );

    render(<StructuresPage />);

    await waitFor(() =>
      expect(mocks.listStructures).toHaveBeenCalledWith(
        "protein-7",
        100,
        0,
        expect.anything()
      )
    );
  });
});
