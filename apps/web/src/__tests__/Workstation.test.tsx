import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ChatInterface } from "@/components/chat/ChatInterface";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { ProteinDetailLayout } from "@/components/protein/ProteinDetailLayout";
import { DEMO_PROTEIN_CATALOG } from "@/data/mock-proteins";
import { buildChainColorMap, DEFAULT_CHAIN_PALETTE } from "@/lib/chain-colors";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
  }),
  usePathname: () => "/",
}));

describe("ProtSynth Workstation Views & Multi-Chain Logic", () => {
  beforeEach(() => {
    pushMock.mockReset();
    // Stub fetch so RCSB network requests resolve cleanly to fallback coordinates in jsdom
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("Offline test mode"))
    );
    // Stub scrollIntoView for jsdom
    Element.prototype.scrollIntoView = vi.fn();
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

  it("renders Home Dashboard with scrollable MVP panel, 4 demo metrics, trend filters, and locked 3D viewer", () => {
    render(<DashboardLayout />);

    expect(
      screen.getByRole("heading", { name: /Explore Proteins with AI-Powered Insights/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Visualize\. Understand\. Discover\./i)).toBeInTheDocument();

    // Verify 4 required metric cards
    expect(screen.getByText("Proteins Analyzed")).toBeInTheDocument();
    expect(screen.getByText("Structure Coverage")).toBeInTheDocument();
    expect(screen.getByText("Protein Interactions")).toBeInTheDocument();
    expect(screen.getByText("Average Response Time")).toBeInTheDocument();

    // Verify scroll isolation classes on MVP panel vs locked 3D panel
    const mvpPanel = screen.getByTestId("mvp-scroll-panel");
    const viewerPanel = screen.getByTestId("locked-3d-viewer-panel");
    expect(mvpPanel.className).toContain("lg:overflow-y-auto");
    expect(viewerPanel.className).toContain("lg:overflow-hidden");

    // Verify Trend timeframe switching (7D, 30D, 90D)
    const btn7d = screen.getByRole("button", { name: "7D" });
    fireEvent.click(btn7d);
    expect(btn7d).toHaveAttribute("aria-pressed", "true");

    // Verify chain legend toggles for default 4-chain Hemoglobin (4HHB)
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
    expect(
      screen.getByRole("button", { name: "Explain the secondary structure." })
    ).toBeInTheDocument();
    expect(screen.getByText(/Open 3D Structure/i)).toBeInTheDocument();
  });

  it("renders Protein Detail page with scientific tabs and resizable divider", () => {
    const sample = DEMO_PROTEIN_CATALOG[0]!;
    render(<ProteinDetailLayout protein={sample} />);

    expect(screen.getByRole("heading", { name: sample.name })).toBeInTheDocument();

    // Verify tabs switch cleanly
    fireEvent.click(screen.getByRole("tab", { name: "Structure" }));
    expect(screen.getByText(/Secondary Structure & Domain Motifs/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Function" }));
    expect(
      screen.getByText(/Catalytic, Allosteric & Ligand-Binding Regions/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Details" }));
    expect(screen.getByText(/Canonical Sequence Preview/i)).toBeInTheDocument();

    // Verify ResizableDivider keyboard & aria attributes (initial 50%)
    const divider = screen.getByRole("separator");
    expect(divider).toHaveAttribute("aria-valuenow", "50");
    fireEvent.keyDown(divider, { key: "ArrowLeft" });
    expect(divider).toHaveAttribute("aria-valuenow", "47");
    fireEvent.keyDown(divider, { key: "ArrowRight" });
    expect(divider).toHaveAttribute("aria-valuenow", "50");
  });
});
