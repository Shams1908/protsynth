import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import ReviewPage from "@/app/review/page";
import { ApiClientError } from "@/services/api-client";
import type { Protein, ReviewDetail, ReviewItem } from "@/types/api";

const mocks = vi.hoisted(() => ({
  listProteins: vi.fn(),
  listReviews: vi.fn(),
  getReview: vi.fn(),
  submitReviewDecision: vi.fn(),
  addReviewAnnotation: vi.fn(),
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

function makeItem(overrides: Partial<ReviewItem> = {}): ReviewItem {
  return {
    finding_id: "finding-1",
    dossier_id: "dossier-1",
    protein_id: "protein-1",
    statement: "The construct was expressed in E. coli.",
    revised_statement: null,
    finding_type: "expression_host",
    support_status: "unassessed",
    review_status: "pending",
    version: 0,
    citations: [{ evidence_id: "evidence-1", quote: "E. coli BL21(DE3)" }],
    resolved_citations: [
      {
        evidence_id: "evidence-1",
        quote: "E. coli BL21(DE3)",
        evidence: {
          id: "evidence-1",
          entity_type: "protein",
          entity_id: "protein-1",
          publication_id: null,
          evidence_type: "expression_host",
          extracted_claim: "Expressed in E. coli BL21(DE3).",
          source_excerpt: "Expressed in E. coli BL21(DE3).",
          confidence: 0.8,
          verification_status: "unverified",
          provenance: {},
        },
      },
    ],
    missing_evidence_ids: [],
    uncertainties: ["Single reported source."],
    run: {
      id: "run-1",
      dossier_id: "dossier-1",
      run_type: "ai_synthesis",
      status: "completed",
      retryable: false,
      retry_count: 0,
      error_code: null,
      error_message: null,
      input_payload: null,
      output_payload: null,
      model_name: "agnes-3.0-flash",
      prompt_version: "research_copilot_v1",
      algorithm_version: "synthesis-v1",
      latency_ms: 10,
      prompt_tokens: 1,
      completion_tokens: 1,
      total_tokens: 2,
      started_at: null,
      finished_at: null,
      created_at: "2026-01-01T00:00:00Z",
    },
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function makeDetail(overrides: Partial<ReviewDetail> = {}): ReviewDetail {
  return { ...makeItem(), history: [], ...overrides };
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.listProteins.mockResolvedValue({ items: [PROTEIN], total: 1, limit: 100, offset: 0 });
});

describe("BL-11 human review", () => {
  it("lists pending findings and resolves citations to evidence", async () => {
    mocks.listReviews.mockResolvedValue({ items: [makeItem()], total: 1, limit: 10, offset: 0 });
    mocks.getReview.mockResolvedValue(makeDetail());

    render(<ReviewPage />);

    expect(await screen.findByText("AI / SYSTEM FINDING")).toBeInTheDocument();
    expect(
      screen.getAllByText("The construct was expressed in E. coli.").length
    ).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /open evidence record/i })).toHaveAttribute(
      "href",
      "/evidence/evidence-1"
    );
    expect(screen.getByText(/agnes-3.0-flash/)).toBeInTheDocument();
  });

  it("records an approval with the current version", async () => {
    mocks.listReviews.mockResolvedValue({ items: [makeItem()], total: 1, limit: 10, offset: 0 });
    mocks.getReview.mockResolvedValue(makeDetail());
    mocks.submitReviewDecision.mockResolvedValue(
      makeDetail({
        review_status: "approved",
        version: 1,
        history: [
          {
            id: "history-1",
            record_type: "decision",
            reviewer: "Dr. Ada",
            previous_status: "pending",
            review_status: "approved",
            review_notes: "Confirmed.",
            reviewed_at: "2026-01-02T00:00:00Z",
          },
        ],
      })
    );

    render(<ReviewPage />);

    await screen.findByLabelText("Reviewer identity");
    fireEvent.change(screen.getByLabelText("Reviewer identity"), {
      target: { value: "Dr. Ada" },
    });
    fireEvent.change(screen.getByLabelText("Decision notes"), {
      target: { value: "Confirmed." },
    });
    fireEvent.click(screen.getByRole("button", { name: /approve/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm decision/i }));

    await waitFor(() =>
      expect(mocks.submitReviewDecision).toHaveBeenCalledWith("finding-1", {
        decision: "approved",
        reviewer: "Dr. Ada",
        notes: "Confirmed.",
        revised_statement: null,
        expected_version: 0,
      })
    );
    expect(
      await screen.findByText(/Decision recorded/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/pending → approved/i)).toBeInTheDocument();
  });

  it("requires a corrected statement when requesting a revision", async () => {
    mocks.listReviews.mockResolvedValue({ items: [makeItem()], total: 1, limit: 10, offset: 0 });
    mocks.getReview.mockResolvedValue(makeDetail());

    render(<ReviewPage />);

    await screen.findByLabelText("Reviewer identity");
    fireEvent.click(screen.getByRole("button", { name: /request revision/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm decision/i }));

    expect(await screen.findByText(/A revision requires a corrected statement/i)).toBeInTheDocument();
    expect(mocks.submitReviewDecision).not.toHaveBeenCalled();
  });

  it("appends an annotation and shows the history", async () => {
    mocks.listReviews.mockResolvedValue({ items: [makeItem()], total: 1, limit: 10, offset: 0 });
    mocks.getReview.mockResolvedValue(
      makeDetail({
        history: [
          {
            id: "annotation-1",
            record_type: "annotation",
            reviewer: "anonymous researcher",
            previous_status: "pending",
            review_status: "pending",
            review_notes: "Consider cohort two.",
            reviewed_at: "2026-01-02T00:00:00Z",
          },
        ],
      })
    );
    mocks.addReviewAnnotation.mockResolvedValue({
      id: "annotation-1",
      record_type: "annotation",
      reviewer: "anonymous researcher",
      previous_status: "pending",
      review_status: "pending",
      review_notes: "Consider cohort two.",
      reviewed_at: "2026-01-02T00:00:00Z",
    });

    render(<ReviewPage />);

    await screen.findByLabelText("Annotation notes");
    fireEvent.change(screen.getByLabelText("Annotation notes"), {
      target: { value: "Consider cohort two." },
    });
    fireEvent.click(screen.getByRole("button", { name: /append annotation/i }));

    await waitFor(() =>
      expect(mocks.addReviewAnnotation).toHaveBeenCalledWith("finding-1", {
        notes: "Consider cohort two.",
        reviewer: null,
      })
    );
    expect(await screen.findByText("Consider cohort two.")).toBeInTheDocument();
    expect(screen.getByText("ANNOTATION")).toBeInTheDocument();
  });

  it("shows an error and retries when the queue fails to load", async () => {
    mocks.listReviews
      .mockRejectedValueOnce(new ApiClientError(503, "HTTP_ERROR", "Review unavailable"))
      .mockResolvedValueOnce({ items: [makeItem()], total: 1, limit: 10, offset: 0 });
    mocks.getReview.mockResolvedValue(makeDetail());

    render(<ReviewPage />);

    expect(await screen.findByText("Review unavailable")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(
      await screen.findByText("The construct was expressed in E. coli.")
    ).toBeInTheDocument();
  });
});