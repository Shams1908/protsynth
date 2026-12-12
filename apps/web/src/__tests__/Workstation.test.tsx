import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ChatInterface } from "@/components/chat/ChatInterface";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { ProteinDetailLayout } from "@/components/protein/ProteinDetailLayout";
import { buildChainColorMap, DEFAULT_CHAIN_PALETTE } from "@/lib/chain-colors";
import type { Protein } from "@/types/api";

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

describe("ProtSynth Workstation Views & Multi-Chain Logic", () => {
  beforeEach(() => {
    pushMock.mockReset();
    Element.prototype.scrollIntoView = vi.fn();

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (String(url).includes("/api/v1/proteins")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [SAMPLE_BACKEND_PROTEIN],
              total: 1,
              limit: 20,
              offset: 0,
            }),
          };
        }
        throw new Error("Offline 3D coordinate fallback");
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

  it("renders Home Dashboard with scrollable MVP panel, live API proteins, trend filters, and locked 3D viewer", async () => {
    render(<DashboardLayout />);

    expect(
      screen.getByRole("heading", { name: /Explore Proteins with AI-Powered Insights/i })
    ).toBeInTheDocument();

    // Wait for GET /api/v1/proteins to populate live protein record
    await waitFor(() => {
      expect(screen.getAllByText("Hemoglobin subunit alpha").length).toBeGreaterThan(0);
    });
    expect(screen.getByText("Proteins in Repository")).toBeInTheDocument();

    // Verify scroll isolation classes on MVP panel vs locked 3D panel
    const mvpPanel = screen.getByTestId("mvp-scroll-panel");
    const viewerPanel = screen.getByTestId("locked-3d-viewer-panel");
    expect(mvpPanel.className).toContain("lg:overflow-y-auto");
    expect(viewerPanel.className).toContain("lg:overflow-hidden");

    // Verify Trend timeframe switching (7D, 30D, 90D)
    const btn7d = screen.getByRole("button", { name: "7D" });
    fireEvent.click(btn7d);
    expect(btn7d).toHaveAttribute("aria-pressed", "true");

    // Verify chain legend toggles
    const chainAButton = screen.getByTitle("Hide Chain A");
    expect(chainAButton).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(chainAButton);
    expect(screen.getByTitle("Show Chain A")).toHaveAttribute("aria-pressed", "false");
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
