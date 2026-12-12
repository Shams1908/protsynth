import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import CopilotPage from "@/app/copilot/page";
import { ApiClientError } from "@/services/api-client";
import type { Protein, Synthesis } from "@/types/api";

const mocks = vi.hoisted(() => ({
  listProteins: vi.fn(),
  listSyntheses: vi.fn(),
  createSynthesis: vi.fn(),
  getSynthesis: vi.fn(),
}));

vi.mock("@/services/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/api-client")>();
  return { ...actual, apiClient: mocks };
});

const PROTEIN: Protein = {
  id: "protein-1",
  accession: "P69905",
  name: "Hemoglobin subunit alpha",
  organism: "Homo sapiens",
  sequence: "MVLSPADKTN",
  sequence_length: 10,
  gene_names: [],
  annotations: {},
  source: "uniprot",
  sequence_checksum: "checksum",
  retrieved_at: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

function makeSynthesis(overrides: Partial<Synthesis> = {}): Synthesis {
  return {
    id: "synthesis-1",
    dossier_id: "dossier-1",
    protein_id: "protein-1",
    research_question: "What expression host was reported?",
    status: "completed",
    provider: "mock",
    model: "agnes-3.0-flash",
    prompt_version: "research_copilot_v1",
    synthesis_version: "mock-1",
    summary: "[MOCK PROVIDER] Synthesized 1 supplied evidence item(s).",
    findings: [
      {
        finding_id: "finding-1",
        statement: "Evidence item ev-1 was supplied for this question.",
        finding_type: "supplied_evidence",
        citations: [{ evidence_id: "evidence-1", quote: "Expressed in E. coli BL21(DE3)." }],
        uncertainties: ["Mock provider: no scientific conclusion is drawn."],
        support_status: "unassessed",
      },
    ],
    cited_evidence_ids: ["evidence-1"],
    evidence_ids_used: ["evidence-1"],
    uncertainties: ["Mock provider disclaimer."],
    limitations: ["Only retrieved evidence was considered."],
    missing_evidence: [],
    suggested_follow_ups: [],
    error_code: null,
    error_message: null,
    review_required: true,
    superseded_by: null,
    created_at: "2026-01-02T00:00:00Z",
    ...overrides,
  };
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.listProteins.mockResolvedValue({ items: [PROTEIN], total: 1, limit: 100, offset: 0 });
  mocks.listSyntheses.mockResolvedValue({ items: [], total: 0, limit: 10, offset: 0 });
});

describe("BL-09 copilot synthesis", () => {
  it("submits a grounded question and renders labelled findings with citations", async () => {
    mocks.createSynthesis.mockResolvedValue(makeSynthesis());

    render(<CopilotPage />);

    await screen.findByLabelText("Select protein context");
    fireEvent.change(screen.getByLabelText("Research question"), {
      target: { value: "What expression host was reported?" },
    });
    fireEvent.click(screen.getByRole("button", { name: /run evidence-grounded synthesis/i }));

    await waitFor(() =>
      expect(mocks.createSynthesis).toHaveBeenCalledWith({
        research_question: "What expression host was reported?",
        protein_id: "protein-1",
      })
    );
    expect(await screen.findByText("AI INTERPRETATION")).toBeInTheDocument();
    expect(screen.getByText("AI GENERATED")).toBeInTheDocument();
    expect(screen.getByText(/Mock provider output/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /open evidence evidence/i })).toHaveAttribute(
      "href",
      "/evidence/evidence-1"
    );
    expect(screen.getByText(/Only retrieved evidence was considered/i)).toBeInTheDocument();
  });

  it("shows an honest configuration-required state when the provider is unavailable", async () => {
    mocks.createSynthesis.mockRejectedValue(
      new ApiClientError(503, "AI_PROVIDER_UNAVAILABLE", "AI provider is not configured.")
    );

    render(<CopilotPage />);

    await screen.findByLabelText("Select protein context");
    fireEvent.change(screen.getByLabelText("Research question"), {
      target: { value: "Anything?" },
    });
    fireEvent.click(screen.getByRole("button", { name: /run evidence-grounded synthesis/i }));

    expect(await screen.findByText(/AI provider not configured/i)).toBeInTheDocument();
    expect(screen.queryByText("AI INTERPRETATION")).not.toBeInTheDocument();
  });

  it("shows an empty state when no proteins are persisted", async () => {
    mocks.listProteins.mockResolvedValue({ items: [], total: 0, limit: 100, offset: 0 });
    render(<CopilotPage />);
    expect(
      await screen.findByText(/Ingest a protein before asking the copilot/i)
    ).toBeInTheDocument();
  });

  it("opens a prior synthesis from persisted history", async () => {
    mocks.listSyntheses.mockResolvedValue({
      items: [makeSynthesis({ summary: "Earlier grounded synthesis." })],
      total: 1,
      limit: 10,
      offset: 0,
    });
    mocks.getSynthesis.mockResolvedValue(makeSynthesis({ summary: "Loaded from history." }));

    render(<CopilotPage />);

    fireEvent.click(await screen.findByText("What expression host was reported?"));
    await waitFor(() => expect(mocks.getSynthesis).toHaveBeenCalledWith("synthesis-1"));
    expect(await screen.findByText("Loaded from history.")).toBeInTheDocument();
  });
});