import { StrictMode } from "react";
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ChatInterface } from "@/components/chat/ChatInterface";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { ProteinDetailLayout } from "@/components/protein/ProteinDetailLayout";
import { useAnalyticsOverview } from "@/features/analytics/hooks/useAnalyticsOverview";
import { useRecentFindings } from "@/features/review/hooks/useRecentFindings";
import { useStructures } from "@/features/structures/hooks/useStructures";
import { buildChainColorMap, DEFAULT_CHAIN_PALETTE } from "@/lib/chain-colors";
import type {
  AnalyticsOverview,
  DashboardSummary,
  Protein,
  ReviewItem,
  Structure,
  StructureCoordinates,
} from "@/types/api";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
  }),
  usePathname: () => "/",
}));

const SAMPLE_BACKEND_PROTEIN: Protein = {
  id: "11111111-2222-4333-8444-555555555555",
  accession: "P69905",
  name: "Hemoglobin subunit alpha",
  organism: "Homo sapiens",
  sequence: "MVLSPADKTNVKAAWGKVGAHAGEYGAEALERMFLSFPTTKTYFPHFDLSH",
  sequence_length: 51,
  gene_names: ["HBA1", "HBA2"],
  annotations: {
    provenance: {
      source_name: "uniprot",
      source_identifier: "P69905",
      source_url: "https://rest.uniprot.org/uniprotkb/P69905.json",
      retrieved_at: "2026-12-11T12:00:00Z",
    },
  },
  source: "uniprot",
  sequence_checksum: "a3f5c9b81234567890abcdef1234567890abcdef1234567890abcdef12345678",
  retrieved_at: "2026-12-11T12:00:00Z",
  created_at: "2026-12-11T12:00:00Z",
  updated_at: "2026-12-11T12:00:00Z",
};

const SAMPLE_SUMMARY: DashboardSummary = {
  counts: {
    proteins: 2,
    structures: 1,
    evidence: 23,
    dossiers: 3,
  },
  recent_window_days: 7,
  recent_proteins: [SAMPLE_BACKEND_PROTEIN],
  recent_dossiers: [],
};

const SAMPLE_ANALYTICS: AnalyticsOverview = {
  proteins: {
    total: 2,
    by_organism: [{ organism: "Homo sapiens", count: 2 }],
    by_source: [{ source: "uniprot", count: 2 }],
  },
  dossiers: {
    total: 3,
    by_status: [{ status: "open", count: 3 }],
  },
  evidence: {
    total: 23,
    by_verification_status: [
      { verification_status: "unverified", count: 21 },
      { verification_status: "verified", count: 2 },
    ],
  },
  structures: {
    total: 1,
    by_type: [{ structure_type: "experimental", count: 1 }],
    by_source: [{ source: "rcsb", count: 1 }],
  },
};

const SAMPLE_FINDING: ReviewItem = {
  finding_id: "finding-1",
  dossier_id: "dossier-1",
  protein_id: SAMPLE_BACKEND_PROTEIN.id,
  statement: "R248Q missense mutation increases aggregation propensity in full-length p53.",
  revised_statement: null,
  finding_type: "mutation_effect",
  support_status: "supported",
  review_status: "pending",
  version: 0,
  citations: [
    { evidence_id: "ev-1", quote: "R248Q missense mutation conferring an increased propensity to aggregate." },
  ],
  resolved_citations: [],
  missing_evidence_ids: [],
  uncertainties: [],
  run: null,
  created_at: "2026-12-13T05:00:00Z",
};

const SAMPLE_STRUCTURE: Structure = {
  id: "struct-1",
  protein_id: SAMPLE_BACKEND_PROTEIN.id,
  construct_id: null,
  pdb_id: "1TUP",
  structure_type: "experimental",
  experimental_method: "X-RAY DIFFRACTION",
  resolution: 2.2,
  source: "rcsb",
  chain_id: "A",
  sequence_coverage: 0.85,
  structure_url: null,
  provenance: null,
};

const SAMPLE_COORDINATES: StructureCoordinates = {
  structure_id: SAMPLE_STRUCTURE.id,
  protein_id: SAMPLE_BACKEND_PROTEIN.id,
  pdb_id: "1TUP",
  format: "pdb",
  coordinates:
    "ATOM      1  CA  ALA A   1      11.104  13.207  10.000  1.00 20.00           C\nEND\n",
  source: "rcsb",
  source_url: "https://files.rcsb.org/download/1TUP.pdb",
  retrieved_at: "2026-12-13T05:00:00Z",
  provenance: null,
};

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

function assertNoDemoValuesPresent() {
  expect(screen.queryByText("14,820")).not.toBeInTheDocument();
  expect(screen.queryByText("91.8%")).not.toBeInTheDocument();
  expect(screen.queryByText("68,450")).not.toBeInTheDocument();
  expect(screen.queryByText("142 ms")).not.toBeInTheDocument();
  expect(screen.queryByText(/4HHB/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/Conf:\s*94%/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/Conf:\s*91%/i)).not.toBeInTheDocument();
}

describe("ProtSynth Workstation Views & Multi-Chain Logic", () => {
  beforeEach(() => {
    pushMock.mockReset();
    Element.prototype.scrollIntoView = vi.fn();

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        const u = String(url);
        if (u.includes("/api/v1/dashboard/summary")) {
          return jsonResponse(SAMPLE_SUMMARY);
        }
        if (u.includes("/api/v1/analytics/overview")) {
          return jsonResponse(SAMPLE_ANALYTICS);
        }
        if (u.includes("/api/v1/reviews")) {
          return jsonResponse({ items: [SAMPLE_FINDING], total: 1, limit: 4, offset: 0 });
        }
        if (u.includes("/api/v1/structures/struct-1/coordinates")) {
          return jsonResponse(SAMPLE_COORDINATES);
        }
        if (u.includes("/api/v1/structures")) {
          return jsonResponse({ items: [SAMPLE_STRUCTURE], total: 1, limit: 20, offset: 0 });
        }
        if (u.includes("/api/v1/proteins")) {
          return jsonResponse({
            items: [SAMPLE_BACKEND_PROTEIN],
            total: 1,
            limit: 20,
            offset: 0,
          });
        }
        return jsonResponse({ error: { code: "NOT_FOUND", message: "Not found", details: {} } }, 404);
      })
    );
  });

  it("assigns distinct neon colours across 6+ protein chains deterministically", () => {
    const chains = ["A", "B", "C", "D", "E", "F"];
    const map = buildChainColorMap(chains, "protsynth_default");

    expect(map.A).toBe("#DFFF00");
    expect(map.B).toBe("#00E5FF");
    expect(map.C).toBe(DEFAULT_CHAIN_PALETTE[2]);
    expect(map.D).toBe(DEFAULT_CHAIN_PALETTE[3]);
    expect(map.E).toBe(DEFAULT_CHAIN_PALETTE[4]);
    expect(map.F).toBe(DEFAULT_CHAIN_PALETTE[5]);
    expect(new Set(Object.values(map)).size).toBe(6);
  });

  it("renders Home Dashboard with real summary KPIs, analytics distributions, synthesis findings, real 3D coordinates, and empty initial recent searches", async () => {
    render(<DashboardLayout />);

    expect(
      screen.getByRole("heading", { name: /Explore Proteins with Evidence-Grounded Intelligence/i })
    ).toBeInTheDocument();

    // Real KPI counts from GET /api/v1/dashboard/summary
    const metricsSection = screen.getByLabelText("Key Platform Metrics");
    expect(await within(metricsSection).findByText("Persisted Proteins")).toBeInTheDocument();
    expect(within(metricsSection).getByText("Persisted Structures")).toBeInTheDocument();
    expect(within(metricsSection).getByText("Evidence Claims")).toBeInTheDocument();
    expect(within(metricsSection).getByText("Research Dossiers")).toBeInTheDocument();
    expect(within(metricsSection).getByText("23")).toBeInTheDocument();
    expect(within(metricsSection).getByText("3")).toBeInTheDocument();

    // Real analytics distributions (no synthetic trend chart)
    const distSection = screen.getByLabelText("Repository Distributions");
    expect(await within(distSection).findByText("Evidence Status")).toBeInTheDocument();
    expect(within(distSection).getByText("21")).toBeInTheDocument();
    expect(within(distSection).getByText("Homo sapiens")).toBeInTheDocument();
    expect(within(distSection).getByRole("link", { name: /Full Analytics/i })).toHaveAttribute(
      "href",
      "/analytics"
    );

    // Persisted synthesis findings with explicit SYNTHESIS FINDING, support_status, review_status
    const findingsSection = screen.getByLabelText("Recent Synthesis Findings");
    expect(await within(findingsSection).findByText(/R248Q missense mutation/i)).toBeInTheDocument();
    expect(within(findingsSection).getByText("SYNTHESIS FINDING")).toBeInTheDocument();
    expect(within(findingsSection).getByText(/support: supported/i)).toBeInTheDocument();
    expect(within(findingsSection).getByText(/review: pending/i)).toBeInTheDocument();
    expect(within(findingsSection).getByText("1 citation")).toBeInTheDocument();
    expect(within(findingsSection).getByRole("link", { name: /Review finding/i })).toHaveAttribute(
      "href",
      "/review?finding=finding-1"
    );

    // All core requests succeeded -> API Connected
    expect(await screen.findByText(/Scientific Workstation • API Connected/i)).toBeInTheDocument();

    // Recent searches starts empty (no pre-seeded P69905, P04637, Hemoglobin)
    const recentSearchesSection = screen.getByLabelText("Recent Searches");
    expect(
      within(recentSearchesSection).getByText(/Submit a search query above/i)
    ).toBeInTheDocument();

    // Verify scroll isolation classes on MVP panel vs locked 3D panel
    const mvpPanel = screen.getByTestId("mvp-scroll-panel");
    const viewerPanel = screen.getByTestId("locked-3d-viewer-panel");
    expect(mvpPanel.className).toContain("lg:overflow-y-auto");
    expect(viewerPanel.className).toContain("lg:overflow-hidden");

    // Verify real backend coordinates endpoint was called for persisted structure
    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/v1/structures/struct-1/coordinates"),
        expect.anything()
      );
    });

    assertNoDemoValuesPresent();
  });

  it("shows loading state, API error, and retry for dashboard summary and analytics without falling back to demo values", async () => {
    let summaryAttempts = 0;
    let resolveSummary!: (val: unknown) => void;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        const u = String(url);
        if (u.includes("/api/v1/dashboard/summary")) {
          summaryAttempts += 1;
          if (summaryAttempts === 1) {
            return new Promise((resolve) => {
              resolveSummary = resolve;
            });
          }
          return jsonResponse(SAMPLE_SUMMARY);
        }
        if (u.includes("/api/v1/analytics/overview")) {
          return jsonResponse(
            { error: { code: "DB_ERROR", message: "Analytics query failed", details: {} } },
            503
          );
        }
        if (u.includes("/api/v1/reviews")) {
          return jsonResponse({ items: [], total: 0, limit: 4, offset: 0 });
        }
        if (u.includes("/api/v1/proteins")) {
          return jsonResponse({ items: [], total: 0, limit: 20, offset: 0 });
        }
        return jsonResponse({ items: [], total: 0, limit: 20, offset: 0 });
      })
    );

    render(<DashboardLayout />);

    // Loading state visible while summary promise is pending
    const metricsSection = screen.getByLabelText("Key Platform Metrics");
    expect(metricsSection.querySelector(".animate-pulse")).not.toBeNull();
    assertNoDemoValuesPresent();

    // Fail first summary request -> honest error + retry, NEVER demo numbers
    resolveSummary(
      jsonResponse(
        { error: { code: "SERVICE_UNAVAILABLE", message: "Summary down", details: {} } },
        503
      )
    );
    expect(await screen.findByText(/Dashboard Summary Unavailable/i)).toBeInTheDocument();
    expect(screen.getByText(/Analytics Unavailable/i)).toBeInTheDocument();
    assertNoDemoValuesPresent();

    // Retry succeeds -> live KPIs appear
    fireEvent.click(screen.getByRole("button", { name: /Retry Summary/i }));
    expect(await within(metricsSection).findByText("Persisted Proteins")).toBeInTheDocument();
    expect(within(metricsSection).getByText("23")).toBeInTheDocument();
  });

  it("renders explicit zero counts, empty distributions, empty findings, and honest empty 3D viewer when database is empty", async () => {
    const emptySummary: DashboardSummary = {
      counts: { proteins: 0, structures: 0, evidence: 0, dossiers: 0 },
      recent_window_days: 7,
      recent_proteins: [],
      recent_dossiers: [],
    };
    const emptyAnalytics: AnalyticsOverview = {
      proteins: { total: 0, by_organism: [], by_source: [] },
      dossiers: { total: 0, by_status: [] },
      evidence: { total: 0, by_verification_status: [] },
      structures: { total: 0, by_type: [], by_source: [] },
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        const u = String(url);
        if (u.includes("/api/v1/dashboard/summary")) return jsonResponse(emptySummary);
        if (u.includes("/api/v1/analytics/overview")) return jsonResponse(emptyAnalytics);
        if (u.includes("/api/v1/reviews")) {
          return jsonResponse({ items: [], total: 0, limit: 4, offset: 0 });
        }
        if (u.includes("/api/v1/proteins")) {
          return jsonResponse({ items: [], total: 0, limit: 20, offset: 0 });
        }
        return jsonResponse({ items: [], total: 0, limit: 20, offset: 0 });
      })
    );

    render(<DashboardLayout />);

    const metricsSection = screen.getByLabelText("Key Platform Metrics");
    expect(await within(metricsSection).findByText("Persisted Proteins")).toBeInTheDocument();
    expect(within(metricsSection).getAllByText("0").length).toBe(4);

    expect(await screen.findByText(/No repository distributions recorded yet/i)).toBeInTheDocument();
    expect(await screen.findByText(/No persisted synthesis findings yet/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open Copilot/i })).toHaveAttribute("href", "/copilot");

    const viewerPanel = screen.getByTestId("locked-3d-viewer-panel");
    expect(within(viewerPanel).getByText(/No persisted 3D structure selected/i)).toBeInTheDocument();
    expect(
      within(viewerPanel).getByRole("link", { name: /Open Structure Laboratory/i })
    ).toHaveAttribute("href", "/structures");

    assertNoDemoValuesPresent();
  });

  it("shows honest empty 3D state when selected protein has no persisted structures, and shows error state when coordinate retrieval fails", async () => {
    // 1. Protein exists, 0 structures
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        const u = String(url);
        if (u.includes("/api/v1/dashboard/summary")) return jsonResponse(SAMPLE_SUMMARY);
        if (u.includes("/api/v1/analytics/overview")) return jsonResponse(SAMPLE_ANALYTICS);
        if (u.includes("/api/v1/reviews")) {
          return jsonResponse({ items: [], total: 0, limit: 4, offset: 0 });
        }
        if (u.includes("/api/v1/structures")) {
          return jsonResponse({ items: [], total: 0, limit: 20, offset: 0 });
        }
        if (u.includes("/api/v1/proteins")) {
          return jsonResponse({ items: [SAMPLE_BACKEND_PROTEIN], total: 1, limit: 20, offset: 0 });
        }
        return jsonResponse({ items: [], total: 0, limit: 20, offset: 0 });
      })
    );

    const { unmount } = render(<DashboardLayout />);
    const viewerPanel = screen.getByTestId("locked-3d-viewer-panel");
    expect(
      await within(viewerPanel).findByText(/No persisted 3D structure for P69905/i)
    ).toBeInTheDocument();
    expect(
      within(viewerPanel).getByRole("link", { name: /Open Structure Laboratory/i })
    ).toHaveAttribute("href", `/structures?protein_id=${SAMPLE_BACKEND_PROTEIN.id}`);
    assertNoDemoValuesPresent();
    unmount();

    // 2. Structure exists, coordinate retrieval fails -> error state, never synthetic fallback
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        const u = String(url);
        if (u.includes("/api/v1/dashboard/summary")) return jsonResponse(SAMPLE_SUMMARY);
        if (u.includes("/api/v1/analytics/overview")) return jsonResponse(SAMPLE_ANALYTICS);
        if (u.includes("/api/v1/reviews")) {
          return jsonResponse({ items: [], total: 0, limit: 4, offset: 0 });
        }
        if (u.includes("/api/v1/structures/struct-1/coordinates")) {
          return jsonResponse(
            { error: { code: "UPSTREAM_ERROR", message: "RCSB unreachable", details: {} } },
            502
          );
        }
        if (u.includes("/api/v1/structures")) {
          return jsonResponse({ items: [SAMPLE_STRUCTURE], total: 1, limit: 20, offset: 0 });
        }
        if (u.includes("/api/v1/proteins")) {
          return jsonResponse({ items: [SAMPLE_BACKEND_PROTEIN], total: 1, limit: 20, offset: 0 });
        }
        return jsonResponse({ items: [], total: 0, limit: 20, offset: 0 });
      })
    );

    render(<DashboardLayout />);
    const viewerPanel2 = screen.getByTestId("locked-3d-viewer-panel");
    expect(await within(viewerPanel2).findByText(/RCSB unreachable/i)).toBeInTheDocument();
    assertNoDemoValuesPresent();
  });

  it("renders Chatbot interface with mock warning, suggested questions, and structure preview cards", () => {
    render(<ChatInterface />);

    expect(screen.getByText(/Mock Conversation Mode/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "What is the function of this protein?" })
    ).toBeInTheDocument();
    expect(screen.getByText(/Open 3D Structure/i)).toBeInTheDocument();
  });

  it("renders Protein Detail page with real backend Protein metadata, tabs, and resizable divider", () => {
    render(<ProteinDetailLayout protein={SAMPLE_BACKEND_PROTEIN} resolvedVia="direct_id" />);

    expect(
      screen.getByRole("heading", { name: SAMPLE_BACKEND_PROTEIN.name })
    ).toBeInTheDocument();
    expect(screen.getByText(/Accession P69905/i)).toBeInTheDocument();

    // Verify tabs switch cleanly
    fireEvent.click(screen.getByRole("tab", { name: "Structure" }));
    expect(
      screen.getByText(/Load Structure Metadata & Update 3D Viewer/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Function" }));
    expect(
      screen.getByText(/Inspect Claim-Level Evidence Record/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Details" }));
    expect(screen.getByText(/Canonical Amino Acid Sequence/i)).toBeInTheDocument();

    // Verify ResizableDivider keyboard & aria attributes (initial 50%)
    const divider = screen.getByRole("separator");
    expect(divider).toHaveAttribute("aria-valuenow", "50");
    fireEvent.keyDown(divider, { key: "ArrowLeft" });
    expect(divider).toHaveAttribute("aria-valuenow", "47");
  });
});

describe("P0.1 Targeted Data Integrity Corrective Pass", () => {
  beforeEach(() => {
    pushMock.mockReset();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("renders real PDB ID and coordinate source provenance in ProteinViewer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        const u = String(url);
        if (u.includes("/api/v1/dashboard/summary")) return jsonResponse(SAMPLE_SUMMARY);
        if (u.includes("/api/v1/analytics/overview")) return jsonResponse(SAMPLE_ANALYTICS);
        if (u.includes("/api/v1/reviews")) {
          return jsonResponse({ items: [], total: 0, limit: 4, offset: 0 });
        }
        if (u.includes("/api/v1/structures/struct-1/coordinates")) {
          return jsonResponse(SAMPLE_COORDINATES);
        }
        if (u.includes("/api/v1/structures")) {
          return jsonResponse({ items: [SAMPLE_STRUCTURE], total: 1, limit: 20, offset: 0 });
        }
        if (u.includes("/api/v1/proteins")) {
          return jsonResponse({ items: [SAMPLE_BACKEND_PROTEIN], total: 1, limit: 20, offset: 0 });
        }
        return jsonResponse({ items: [], total: 0, limit: 20, offset: 0 });
      })
    );

    render(<DashboardLayout />);
    const viewerPanel = screen.getByTestId("locked-3d-viewer-panel");
    expect(await within(viewerPanel).findByText("1TUP")).toBeInTheDocument();
    expect(
      await within(viewerPanel).findByText("rcsb via ProtSynth API • 1TUP")
    ).toBeInTheDocument();
  });

  it("never selects a structure belonging to a different protein", async () => {
    const foreignStructure: Structure = {
      ...SAMPLE_STRUCTURE,
      id: "struct-foreign",
      protein_id: "99999999-9999-4999-8999-999999999999",
      pdb_id: "9XYZ",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        const u = String(url);
        if (u.includes("/api/v1/dashboard/summary")) return jsonResponse(SAMPLE_SUMMARY);
        if (u.includes("/api/v1/analytics/overview")) return jsonResponse(SAMPLE_ANALYTICS);
        if (u.includes("/api/v1/reviews")) {
          return jsonResponse({ items: [], total: 0, limit: 4, offset: 0 });
        }
        if (u.includes("/api/v1/structures")) {
          return jsonResponse({ items: [foreignStructure], total: 1, limit: 20, offset: 0 });
        }
        if (u.includes("/api/v1/proteins")) {
          return jsonResponse({ items: [SAMPLE_BACKEND_PROTEIN], total: 1, limit: 20, offset: 0 });
        }
        return jsonResponse({ items: [], total: 0, limit: 20, offset: 0 });
      })
    );

    render(<DashboardLayout />);
    const viewerPanel = screen.getByTestId("locked-3d-viewer-panel");
    expect(
      await within(viewerPanel).findByText(/No persisted 3D structure for P69905/i)
    ).toBeInTheDocument();
    expect(within(viewerPanel).queryByText("9XYZ")).not.toBeInTheDocument();
  });

  it.each([
    ["structure_id", { ...SAMPLE_COORDINATES, structure_id: "struct-wrong" }],
    ["protein_id", { ...SAMPLE_COORDINATES, protein_id: "protein-wrong" }],
    ["pdb_id", { ...SAMPLE_COORDINATES, pdb_id: "9BAD" }],
  ])("rejects coordinate payload with mismatched %s", async (field, badPayload) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        const u = String(url);
        if (u.includes("/api/v1/dashboard/summary")) return jsonResponse(SAMPLE_SUMMARY);
        if (u.includes("/api/v1/analytics/overview")) return jsonResponse(SAMPLE_ANALYTICS);
        if (u.includes("/api/v1/reviews")) {
          return jsonResponse({ items: [], total: 0, limit: 4, offset: 0 });
        }
        if (u.includes("/api/v1/structures/struct-1/coordinates")) {
          return jsonResponse(badPayload);
        }
        if (u.includes("/api/v1/structures")) {
          return jsonResponse({ items: [SAMPLE_STRUCTURE], total: 1, limit: 20, offset: 0 });
        }
        if (u.includes("/api/v1/proteins")) {
          return jsonResponse({ items: [SAMPLE_BACKEND_PROTEIN], total: 1, limit: 20, offset: 0 });
        }
        return jsonResponse({ items: [], total: 0, limit: 20, offset: 0 });
      })
    );

    render(<DashboardLayout />);
    const viewerPanel = screen.getByTestId("locked-3d-viewer-panel");
    expect(
      await within(viewerPanel).findByText(new RegExp(`Coordinate payload ${field} mismatch`, "i"))
    ).toBeInTheDocument();
    expect(within(viewerPanel).queryByText(/rcsb via ProtSynth API/i)).not.toBeInTheDocument();
  });

  it("ignores stale structure responses when switching proteins while a previous request is pending", async () => {
    const proteinB: Protein = {
      ...SAMPLE_BACKEND_PROTEIN,
      id: "22222222-2222-4333-8444-555555555555",
      accession: "P04637",
      name: "Cellular tumor antigen p53",
      gene_names: ["TP53"],
    };
    const structB: Structure = {
      ...SAMPLE_STRUCTURE,
      id: "struct-b",
      protein_id: proteinB.id,
      pdb_id: "2OCJ",
    };
    const coordsB: StructureCoordinates = {
      ...SAMPLE_COORDINATES,
      structure_id: structB.id,
      protein_id: proteinB.id,
      pdb_id: "2OCJ",
    };

    let resolveProteinAStructures!: (val: unknown) => void;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        const u = String(url);
        if (u.includes("/api/v1/dashboard/summary")) return jsonResponse(SAMPLE_SUMMARY);
        if (u.includes("/api/v1/analytics/overview")) return jsonResponse(SAMPLE_ANALYTICS);
        if (u.includes("/api/v1/reviews")) {
          return jsonResponse({ items: [], total: 0, limit: 4, offset: 0 });
        }
        if (u.includes(`/api/v1/structures?`) && u.includes(`protein_id=${SAMPLE_BACKEND_PROTEIN.id}`)) {
          return new Promise((resolve) => {
            resolveProteinAStructures = resolve;
          });
        }
        if (u.includes(`/api/v1/structures?`) && u.includes(`protein_id=${proteinB.id}`)) {
          return jsonResponse({ items: [structB], total: 1, limit: 20, offset: 0 });
        }
        if (u.includes("/api/v1/structures/struct-b/coordinates")) {
          return jsonResponse(coordsB);
        }
        if (u.includes("/api/v1/proteins")) {
          return jsonResponse({
            items: [SAMPLE_BACKEND_PROTEIN, proteinB],
            total: 2,
            limit: 20,
            offset: 0,
          });
        }
        return jsonResponse({ items: [], total: 0, limit: 20, offset: 0 });
      })
    );

    render(<DashboardLayout />);
    // Wait for protein B to appear in the list, then switch to protein B BEFORE protein A's structures resolve
    const selectBBtn = await screen.findByLabelText("Load Cellular tumor antigen p53 in 3D viewer");
    fireEvent.click(selectBBtn);

    const viewerPanel = screen.getByTestId("locked-3d-viewer-panel");
    expect(await within(viewerPanel).findByText("2OCJ")).toBeInTheDocument();

    // Now resolve the stale protein A structure response -> must NOT overwrite 2OCJ with 1TUP
    await act(async () => {
      resolveProteinAStructures(
        jsonResponse({ items: [SAMPLE_STRUCTURE], total: 1, limit: 20, offset: 0 })
      );
    });

    expect(within(viewerPanel).getByText("2OCJ")).toBeInTheDocument();
    expect(within(viewerPanel).queryByText("1TUP")).not.toBeInTheDocument();
  });

  it("prevents overlapping refreshes in useAnalyticsOverview and useRecentFindings from overwriting newer results", async () => {
    let analyticsCall = 0;
    let resolveAnalytics1!: (val: unknown) => void;
    let resolveAnalytics2!: (val: unknown) => void;

    let findingsCall = 0;
    let resolveFindings1!: (val: unknown) => void;
    let resolveFindings2!: (val: unknown) => void;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        const u = String(url);
        if (u.includes("/api/v1/analytics/overview")) {
          analyticsCall += 1;
          if (analyticsCall === 1) {
            return new Promise((resolve) => {
              resolveAnalytics1 = resolve;
            });
          }
          return new Promise((resolve) => {
            resolveAnalytics2 = resolve;
          });
        }
        if (u.includes("/api/v1/reviews")) {
          findingsCall += 1;
          if (findingsCall === 1) {
            return new Promise((resolve) => {
              resolveFindings1 = resolve;
            });
          }
          return new Promise((resolve) => {
            resolveFindings2 = resolve;
          });
        }
        return jsonResponse({}, 404);
      })
    );

    const { result: analyticsHook } = renderHook(() => useAnalyticsOverview());
    const { result: findingsHook } = renderHook(() => useRecentFindings(4));

    // Trigger overlapping second requests before the first ones settle
    act(() => {
      void analyticsHook.current.refresh();
      void findingsHook.current.refresh();
    });

    // Newer requests resolve FIRST
    await act(async () => {
      resolveAnalytics2(
        jsonResponse({
          ...SAMPLE_ANALYTICS,
          evidence: { total: 99, by_verification_status: [{ verification_status: "verified", count: 99 }] },
        })
      );
      resolveFindings2(
        jsonResponse({
          items: [{ ...SAMPLE_FINDING, finding_id: "finding-new", statement: "Latest finding" }],
          total: 1,
          limit: 4,
          offset: 0,
        })
      );
    });

    await waitFor(() => expect(analyticsHook.current.overview?.evidence.total).toBe(99));
    await waitFor(() => expect(findingsHook.current.findings[0]?.finding_id).toBe("finding-new"));

    // Stale first requests resolve AFTER -> must be ignored
    await act(async () => {
      resolveAnalytics1(jsonResponse(SAMPLE_ANALYTICS));
      resolveFindings1(
        jsonResponse({
          items: [{ ...SAMPLE_FINDING, finding_id: "finding-stale", statement: "Stale finding" }],
          total: 1,
          limit: 4,
          offset: 0,
        })
      );
    });

    expect(analyticsHook.current.overview?.evidence.total).toBe(99);
    expect(findingsHook.current.findings[0]?.finding_id).toBe("finding-new");
  });

  it("displays unknown analytics categories returned by the API instead of silently discarding them", async () => {
    const analyticsWithUnknowns: AnalyticsOverview = {
      ...SAMPLE_ANALYTICS,
      evidence: {
        total: 26,
        by_verification_status: [
          { verification_status: "unverified", count: 21 },
          { verification_status: "verified", count: 2 },
          { verification_status: "pending_audit", count: 3 },
        ],
      },
      structures: {
        total: 5,
        by_type: [
          { structure_type: "experimental", count: 1 },
          { structure_type: "hybrid_cryo_model", count: 4 },
        ],
        by_source: [{ source: "rcsb", count: 5 }],
      },
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        const u = String(url);
        if (u.includes("/api/v1/dashboard/summary")) return jsonResponse(SAMPLE_SUMMARY);
        if (u.includes("/api/v1/analytics/overview")) return jsonResponse(analyticsWithUnknowns);
        if (u.includes("/api/v1/reviews")) {
          return jsonResponse({ items: [], total: 0, limit: 4, offset: 0 });
        }
        if (u.includes("/api/v1/proteins")) {
          return jsonResponse({ items: [], total: 0, limit: 20, offset: 0 });
        }
        return jsonResponse({ items: [], total: 0, limit: 20, offset: 0 });
      })
    );

    render(<DashboardLayout />);
    const distSection = screen.getByLabelText("Repository Distributions");
    expect(await within(distSection).findByText("pending_audit")).toBeInTheDocument();
    expect(within(distSection).getByText("hybrid_cryo_model")).toBeInTheDocument();
  });

  it("distinguishes API Partially Available from Backend Disconnected in the status pill", async () => {
    // 1. Partial failure: summary + analytics fail, proteins + reviews succeed -> API Partially Available
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        const u = String(url);
        if (u.includes("/api/v1/dashboard/summary") || u.includes("/api/v1/analytics/overview")) {
          return jsonResponse({ error: { code: "ERR", message: "Down", details: {} } }, 503);
        }
        return jsonResponse({ items: [], total: 0, limit: 20, offset: 0 });
      })
    );

    const { unmount } = render(<DashboardLayout />);
    expect(
      await screen.findByText(/Scientific Workstation • API Partially Available/i)
    ).toBeInTheDocument();
    unmount();

    // 2. All core requests fail -> Backend Disconnected
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () =>
        jsonResponse({ error: { code: "ERR", message: "All down", details: {} } }, 503)
      )
    );

    render(<DashboardLayout />);
    expect(
      await screen.findByText(/Scientific Workstation • Backend Disconnected/i)
    ).toBeInTheDocument();
  });

  it("keeps status at Checking API... while any core request is still pending even after one fails", async () => {
    let resolveProteins!: (v: unknown) => void;
    let resolveAnalytics!: (v: unknown) => void;
    let resolveReviews!: (v: unknown) => void;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        const u = String(url);
        if (u.includes("/api/v1/dashboard/summary")) {
          return jsonResponse({ error: { code: "ERR", message: "Summary down", details: {} } }, 503);
        }
        if (u.includes("/api/v1/proteins")) {
          return new Promise((resolve) => {
            resolveProteins = resolve;
          });
        }
        if (u.includes("/api/v1/analytics/overview")) {
          return new Promise((resolve) => {
            resolveAnalytics = resolve;
          });
        }
        if (u.includes("/api/v1/reviews")) {
          return new Promise((resolve) => {
            resolveReviews = resolve;
          });
        }
        return jsonResponse({ items: [], total: 0, limit: 20, offset: 0 });
      })
    );

    render(<DashboardLayout />);

    // Summary has already failed, but the other 3 core requests are still pending -> must stay Checking API...
    expect(await screen.findByText(/Dashboard Summary Unavailable/i)).toBeInTheDocument();
    expect(screen.getByText(/Scientific Workstation • Checking API\.\.\./i)).toBeInTheDocument();

    // Settle the remaining 3 core requests -> transitions to API Partially Available
    await act(async () => {
      resolveProteins(jsonResponse({ items: [], total: 0, limit: 20, offset: 0 }));
      resolveAnalytics(jsonResponse(SAMPLE_ANALYTICS));
      resolveReviews(jsonResponse({ items: [], total: 0, limit: 4, offset: 0 }));
    });

    expect(
      await screen.findByText(/Scientific Workstation • API Partially Available/i)
    ).toBeInTheDocument();
  });

  it("handles React Strict Mode double-mount cleanly for useStructures, useAnalyticsOverview, and useRecentFindings", async () => {
    const signals: Record<string, Array<AbortSignal | undefined>> = {
      structures: [],
      analytics: [],
      reviews: [],
    };
    let resolveStaleStructures!: (v: unknown) => void;
    let resolveStaleAnalytics!: (v: unknown) => void;
    let resolveStaleReviews!: (v: unknown) => void;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        const u = String(url);
        if (u.includes("/api/v1/structures")) {
          signals.structures!.push(init?.signal ?? undefined);
          if (signals.structures!.length === 1) {
            return new Promise((resolve) => {
              resolveStaleStructures = resolve;
            });
          }
          return jsonResponse({ items: [SAMPLE_STRUCTURE], total: 1, limit: 20, offset: 0 });
        }
        if (u.includes("/api/v1/analytics/overview")) {
          signals.analytics!.push(init?.signal ?? undefined);
          if (signals.analytics!.length === 1) {
            return new Promise((resolve) => {
              resolveStaleAnalytics = resolve;
            });
          }
          return jsonResponse(SAMPLE_ANALYTICS);
        }
        if (u.includes("/api/v1/reviews")) {
          signals.reviews!.push(init?.signal ?? undefined);
          if (signals.reviews!.length === 1) {
            return new Promise((resolve) => {
              resolveStaleReviews = resolve;
            });
          }
          return jsonResponse({ items: [SAMPLE_FINDING], total: 1, limit: 4, offset: 0 });
        }
        return jsonResponse({}, 404);
      })
    );

    const { result: structRes } = renderHook(
      () => useStructures(SAMPLE_BACKEND_PROTEIN.id, 20, 0),
      { wrapper: StrictMode }
    );
    const { result: analyticsRes } = renderHook(() => useAnalyticsOverview(), {
      wrapper: StrictMode,
    });
    const { result: findingsRes } = renderHook(() => useRecentFindings(4), {
      wrapper: StrictMode,
    });

    await waitFor(() => {
      expect(structRes.current.isLoading).toBe(false);
      expect(analyticsRes.current.isLoading).toBe(false);
      expect(findingsRes.current.isLoading).toBe(false);
    });

    // Initial Strict Mode mount requests were aborted by cleanup
    expect(signals.structures!.length).toBeGreaterThanOrEqual(2);
    expect(signals.structures![0]?.aborted).toBe(true);
    expect(signals.analytics![0]?.aborted).toBe(true);
    expect(signals.reviews![0]?.aborted).toBe(true);

    // Subsequent requests populated real data cleanly
    expect(structRes.current.structures[0]?.pdb_id).toBe("1TUP");
    expect(analyticsRes.current.overview?.evidence.total).toBe(23);
    expect(findingsRes.current.findings[0]?.finding_id).toBe("finding-1");

    // Resolving the aborted first requests later must NOT overwrite latest results
    await act(async () => {
      resolveStaleStructures(
        jsonResponse({ items: [{ ...SAMPLE_STRUCTURE, pdb_id: "STALE" }], total: 1, limit: 20, offset: 0 })
      );
      resolveStaleAnalytics(
        jsonResponse({ ...SAMPLE_ANALYTICS, evidence: { total: 999, by_verification_status: [] } })
      );
      resolveStaleReviews(
        jsonResponse({
          items: [{ ...SAMPLE_FINDING, finding_id: "stale-finding" }],
          total: 1,
          limit: 4,
          offset: 0,
        })
      );
    });

    expect(structRes.current.structures[0]?.pdb_id).toBe("1TUP");
    expect(analyticsRes.current.overview?.evidence.total).toBe(23);
    expect(findingsRes.current.findings[0]?.finding_id).toBe("finding-1");
  });
});
