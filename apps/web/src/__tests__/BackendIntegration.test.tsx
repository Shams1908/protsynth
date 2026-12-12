import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import DossiersPage from "@/app/dossiers/page";
import EvidencePage from "@/app/evidence/page";
import ExplorePage from "@/app/explore/page";
import SettingsPage from "@/app/settings/page";
import StructuresPage from "@/app/structures/page";
import { DossierDetailView } from "@/features/dossiers/components/DossierDetailView";
import { ProteinDetailView } from "@/features/proteins/components/ProteinDetailView";
import { ApiClientError, ProtSynthApiClient } from "@/services/api-client";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
  usePathname: () => "/explore",
}));

const MOCK_PROTEIN = {
  id: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
  accession: "P04637",
  name: "Cellular tumor antigen p53",
  organism: "Homo sapiens",
  sequence: "MEEPQSDPSVEPPLSQETFSDLWKLLPENNVLSPLPSQAMDDLMLSPDDIEQWFTEDPGP",
  sequence_length: 60,
  gene_names: ["TP53"],
  annotations: {
    provenance: {
      source_name: "uniprot",
      source_identifier: "P04637",
      source_url: "https://rest.uniprot.org/uniprotkb/P04637.json",
      retrieved_at: "2026-12-11T14:00:00Z",
    },
  },
  source: "uniprot",
  sequence_checksum: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  retrieved_at: "2026-12-11T14:00:00Z",
  created_at: "2026-12-11T14:00:00Z",
  updated_at: "2026-12-11T14:00:00Z",
};

describe("ProtSynth Backend API Integration Suite", () => {
  beforeEach(() => {
    pushMock.mockReset();
    vi.restoreAllMocks();
  });

  // 1. Centralized API Client
  it("normalizes network failures and unwired 404 routes consistently in ProtSynthApiClient", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const client = new ProtSynthApiClient("http://localhost:8001");

    await expect(client.listProteins()).rejects.toMatchObject({
      status: 0,
      code: "NETWORK_UNAVAILABLE",
      isNetworkUnavailable: true,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ detail: "Not Found" }),
      })
    );

    try {
      await client.listDossiers();
      expect.fail("Expected ROUTE_UNAVAILABLE error");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      expect((err as ApiClientError).code).toBe("ROUTE_UNAVAILABLE");
      expect((err as ApiClientError).isNotImplemented).toBe(true);
    }
  });

  // 2, 3, 4 & 5. Protein listing, search, external_candidates separation, and ingestion
  it("integrates protein listing, separates internal matches from external_candidates, and ingests an accession", async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
      const url = String(input);

      if (url.includes("/api/v1/proteins?limit=")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: [MOCK_PROTEIN],
            total: 1,
            limit: 50,
            offset: 0,
          }),
        };
      }

      if (url.endsWith("/api/v1/proteins/search") && init?.method === "POST") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: [MOCK_PROTEIN],
            total: 1,
            limit: 20,
            offset: 0,
            external_candidates: [
              {
                accession: "P68871",
                name: "Hemoglobin subunit beta",
                organism: "Homo sapiens",
                source: "uniprot",
                sequence_checksum: "checksum_beta_1234567890",
                provenance: {
                  source_name: "uniprot",
                  source_identifier: "P68871",
                  retrieved_at: "2026-12-11T15:00:00Z",
                },
              },
            ],
          }),
        };
      }

      if (url.endsWith("/api/v1/proteins/ingest") && init?.method === "POST") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            accession: "P68871",
            protein_id: "22222222-3333-4444-8555-666666666666",
            created: true,
            updated: false,
            snapshot_id: "snap-001",
            snapshot_created: true,
            content_hash: "hash_beta_987654321",
            retrieved_at: "2026-12-11T15:01:00Z",
          }),
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<ExplorePage />);

    // Verify listing loaded
    await waitFor(() => {
      expect(screen.getByText("Cellular tumor antigen p53")).toBeInTheDocument();
    });

    // Execute search
    const searchInput = screen.getByLabelText("Protein search query");
    fireEvent.change(searchInput, { target: { value: "Hemoglobin" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    // Verify strict UI separation between Internal Protein Matches and External Candidates
    await waitFor(() => {
      expect(screen.getByText(/Internal Protein Matches \(1\)/i)).toBeInTheDocument();
      expect(screen.getByText(/External Candidates \(1\)/i)).toBeInTheDocument();
    });

    expect(screen.getByText("Hemoglobin subunit beta")).toBeInTheDocument();
    expect(screen.getByText(/External Candidate • uniprot/i)).toBeInTheDocument();
    expect(screen.getByText(/checksum_bet…/i)).toBeInTheDocument();

    // Trigger ingestion directly from external candidate action
    fireEvent.click(screen.getByRole("button", { name: /Ingest Record/i }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith(
        "/protein/22222222-3333-4444-8555-666666666666"
      );
    });
  });

  // 6. Protein detail fetching (UUID + non-UUID accession resolution + 404 handling)
  it("resolves protein detail by accession when URL param is not a UUID and handles 404 cleanly", async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: string) => {
      const url = String(input);
      if (url.endsWith("/api/v1/proteins/P04637")) {
        return {
          ok: false,
          status: 404,
          json: async () => ({
            error: { code: "NOT_FOUND", message: "Protein 'P04637' was not found.", details: {} },
          }),
        };
      }
      if (url.endsWith("/api/v1/proteins/search")) {
        return {
          ok: false,
          status: 501,
          json: async () => ({
            error: { code: "NOT_IMPLEMENTED", message: "Search not implemented", details: {} },
          }),
        };
      }
      if (url.includes("/api/v1/proteins?limit=100")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: [MOCK_PROTEIN],
            total: 1,
            limit: 100,
            offset: 0,
          }),
        };
      }
      throw new Error("Offline 3D coordinates");
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<ProteinDetailView identifier="P04637" />);

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Cellular tumor antigen p53" })
      ).toBeInTheDocument();
    });
    expect(screen.getByText(/LIVE RECORD • list_lookup/i)).toBeInTheDocument();
  });

  // 7. Dossier listing and detail
  it("fetches and renders Dossier listing and Dossier detail views", async () => {
    const sampleDossier = {
      id: "doss-1111-2222-3333-444444444444",
      protein_id: MOCK_PROTEIN.id,
      research_question: "Which p53 core domain constructs maximize soluble E. coli yield?",
      status: "open",
      created_at: "2026-12-11T10:00:00Z",
      updated_at: "2026-12-11T11:00:00Z",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (input: string) => {
        const url = String(input);
        if (url.includes("/api/v1/dossiers?")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [sampleDossier],
              total: 1,
              limit: 20,
              offset: 0,
            }),
          };
        }
        if (url.includes(`/api/v1/dossiers/${sampleDossier.id}`)) {
          return {
            ok: true,
            status: 200,
            json: async () => sampleDossier,
          };
        }
        if (url.includes(`/api/v1/proteins/${MOCK_PROTEIN.id}`)) {
          return {
            ok: true,
            status: 200,
            json: async () => MOCK_PROTEIN,
          };
        }
        throw new Error(`Unexpected URL: ${url}`);
      })
    );

    const { unmount } = render(<DossiersPage />);
    await waitFor(() => {
      expect(
        screen.getByText(/Which p53 core domain constructs maximize soluble E\. coli yield\?/i)
      ).toBeInTheDocument();
    });
    unmount();

    render(<DossierDetailView dossierId={sampleDossier.id} />);
    await waitFor(() => {
      expect(
        screen.getByRole("heading", {
          name: /Which p53 core domain constructs maximize soluble E\. coli yield\?/i,
        })
      ).toBeInTheDocument();
      expect(screen.getByText("Cellular tumor antigen p53")).toBeInTheDocument();
    });
  });

  // 8. Construct, Structure, and Evidence fetching
  it("fetches Construct, Structure, and Evidence records via their respective endpoints", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (input: string) => {
        const url = String(input);
        if (url.includes("/api/v1/structures/struct-001")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: "struct-001",
              protein_id: MOCK_PROTEIN.id,
              construct_id: "const-001",
              pdb_id: "1TUP",
              structure_type: "experimental",
              experimental_method: "X-RAY DIFFRACTION",
              resolution: 2.2,
              source: "rcsb",
              chain_id: "A",
              sequence_coverage: 0.85,
              structure_url: null,
            }),
          };
        }
        if (url.includes("/api/v1/constructs/const-001")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: "const-001",
              protein_id: MOCK_PROTEIN.id,
              construct_name: "p53-DBD(94-292)-His6",
              sequence: null,
              start_residue: 94,
              end_residue: 292,
              mutations: ["R248Q"],
              tags: ["His6"],
              expression_host: "Escherichia coli BL21(DE3)",
              experimental_conditions: {},
              reported_outcome: "Soluble monomer",
              source_publication_id: null,
              created_at: "2026-12-11T10:00:00Z",
            }),
          };
        }
        if (url.includes("/api/v1/evidence/evid-001")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: "evid-001",
              entity_type: "construct",
              entity_id: "const-001",
              publication_id: "PMID:123456",
              evidence_type: "expression_stability",
              extracted_claim: "Zn2+ supplementation stabilizes the L2/L3 DNA-binding loop.",
              source_excerpt: "Addition of 50 uM ZnSO4 prevented aggregation at 20 C.",
              confidence: 0.93,
              verification_status: "verified",
              provenance: { extractor: "agnes-3.0-flash" },
            }),
          };
        }
        throw new Error("Offline 3D coordinates");
      })
    );

    const { unmount } = render(<StructuresPage />);

    fireEvent.change(screen.getByLabelText("Structure UUID"), {
      target: { value: "struct-001" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Fetch Structure/i }));

    await waitFor(() => {
      expect(screen.getByText("PDB 1TUP")).toBeInTheDocument();
    });

    // Follow linked construct button
    fireEvent.click(screen.getByRole("button", { name: /Load Linked Construct/i }));

    await waitFor(() => {
      expect(screen.getByText("p53-DBD(94-292)-His6")).toBeInTheDocument();
      expect(screen.getByText("Escherichia coli BL21(DE3)")).toBeInTheDocument();
    });
    unmount();

    // Test Evidence Explorer
    render(<EvidencePage />);
    fireEvent.change(screen.getByLabelText("Evidence UUID"), {
      target: { value: "evid-001" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Fetch Evidence/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Zn2\+ supplementation stabilizes the L2\/L3 DNA-binding loop\./i)
      ).toBeInTheDocument();
      expect(screen.getByText(/93\.0% \(0\.93\)/i)).toBeInTheDocument();
      expect(screen.getAllByText(/verified/i).length).toBeGreaterThan(0);
    });
  });

  // 9 & 10. Backend Health vs Readiness distinction and Unavailable state
  it("distinguishes Backend Online & Not Ready (503 /ready) from Online & Ready and Unavailable", async () => {
    // Case A: /health succeeds (200 ok), /ready returns 503 degraded -> MUST NOT mark ready
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (input: string) => {
        const url = String(input);
        if (url.endsWith("/health")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              status: "ok",
              service: "ProtSynth API",
              version: "0.1.0",
              environment: "development",
            }),
          };
        }
        if (url.endsWith("/ready")) {
          return {
            ok: false,
            status: 503,
            json: async () => ({
              status: "degraded",
              database: "unavailable",
              ai_provider: "mock",
            }),
          };
        }
        throw new Error(`Unexpected URL: ${url}`);
      })
    );

    const { unmount } = render(<SettingsPage />);

    await waitFor(() => {
      expect(
        screen.getByText(/Backend Online — Not Ready \(Degraded\)/i)
      ).toBeInTheDocument();
    });
    expect(screen.getAllByText("unavailable").length).toBeGreaterThan(0);
    unmount();

    // Case B: Backend completely offline -> Backend Unavailable
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNREFUSED")));
    render(<SettingsPage />);

    await waitFor(() => {
      expect(screen.getByText("Backend Unavailable")).toBeInTheDocument();
    });
  });
});
