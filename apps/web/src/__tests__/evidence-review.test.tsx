import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import EvidenceExplorerPage from "@/app/evidence/page";
import EvidenceDetailPage from "@/app/evidence/[evidenceId]/page";
import { EvidenceSourcesPanel } from "@/features/evidence/components/EvidenceSourcesPanel";
import { ApiClientError } from "@/lib/api/errors";
import type {
  Evidence,
  EvidenceDetail,
  EvidenceSource,
  EvidenceSummary,
  ExtractionRun,
  Protein,
} from "@/types/api";

const nav = vi.hoisted(() => ({ evidenceId: "ev-1" }));

const mocks = vi.hoisted(() => ({
  listProteins: vi.fn(),
  listEvidence: vi.fn(),
  getEvidence: vi.fn(),
  getEvidenceSummary: vi.fn(),
  reviewEvidence: vi.fn(),
  listExtractionRuns: vi.fn(),
  getPublicationFullText: vi.fn(),
}));

vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return { ...actual, apiClient: mocks };
});

vi.mock("next/navigation", () => ({
  useParams: () => ({ evidenceId: nav.evidenceId }),
}));

function makeProtein(overrides: Partial<Protein> = {}): Protein {
  return {
    id: "protein-1",
    accession: "P04637",
    name: "Cellular tumor antigen p53",
    organism: "Homo sapiens",
    sequence: "MEEPQSDPSV",
    sequence_length: 393,
    gene_names: ["TP53"],
    annotations: {},
    source: "uniprot",
    sequence_checksum: "chk-1",
    retrieved_at: "2026-01-01T00:00:00Z",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-02T00:00:00Z",
    ...overrides,
  };
}

function makeSummary(overrides: Partial<EvidenceSummary> = {}): EvidenceSummary {
  return {
    entity_type: "protein",
    entity_id: "protein-1",
    total: 7,
    by_verification_status: {
      unverified: 4,
      verified: 1,
      rejected: 1,
      disputed: 1,
    },
    by_claim_category: {
      construct: 2,
      mutation: 2,
      expression_host: 2,
      experimental_condition: 1,
    },
    ...overrides,
  };
}

function makeSource(overrides: Partial<EvidenceSource> = {}): EvidenceSource {
  const paragraph =
    "The P04637 construct spanning residues 94-312 was expressed with a His6 tag in E. coli BL21(DE3).";
  const quote = "residues 94-312";
  const start = paragraph.indexOf(quote);
  return {
    id: "src-1",
    evidence_id: "ev-1",
    extraction_run_id: "run-1",
    publication_id: "pub-1",
    full_text_version_id: "ftv-1",
    paragraph_id: "para-1",
    source_snapshot_id: "snap-1",
    quote_text: quote,
    quote_char_start: start,
    quote_char_end: start + quote.length,
    paragraph_text: paragraph,
    paragraph_key: "sec-methods:p1",
    section_path: "Methods > Cloning",
    section_type: "methods",
    section_heading: "Cloning and Expression",
    created_at: "2026-12-13T00:00:00Z",
    ...overrides,
  };
}

function makeRun(overrides: Partial<ExtractionRun> = {}): ExtractionRun {
  return {
    id: "run-1",
    protein_id: "protein-1",
    publication_id: "pub-1",
    full_text_version_id: "ftv-1",
    status: "completed",
    extractor_type: "deterministic_rule",
    extractor_version: "1.0.0",
    model_name: null,
    prompt_version: null,
    selected_section_types: ["methods", "results"],
    input_paragraph_count: 14,
    claims_created: 5,
    claims_reused: 2,
    error_code: null,
    error_message: null,
    started_at: "2026-12-13T01:00:00Z",
    finished_at: "2026-12-13T01:00:04Z",
    created_at: "2026-12-13T01:00:00Z",
    ...overrides,
  };
}

function makeDetail(overrides: Partial<EvidenceDetail> = {}): EvidenceDetail {
  return {
    id: "ev-1",
    entity_type: "protein",
    entity_id: "protein-1",
    publication_id: "pub-1",
    evidence_type: "construct",
    claim_category: "construct",
    extracted_claim: "Construct spanning residues 94-312 with His6 tag.",
    source_excerpt: "residues 94-312",
    confidence: 0.9,
    verification_status: "unverified",
    assertion_mode: "explicit",
    version: 0,
    source_count: 1,
    structured_payload: {
      construct_name: "P04637_94_312",
      start_residue: 94,
      end_residue: 312,
      coordinate_system: "uniprot_canonical",
      tags: ["His6"],
      deletions: [],
      original_text: "residues 94-312",
      validation_warnings: [],
    },
    corrected_payload: null,
    provenance: { extractor: "deterministic_rule" },
    extraction_run_id: "run-1",
    extraction_run: makeRun(),
    sources: [makeSource()],
    review_history: [],
    ...overrides,
  };
}

beforeEach(() => {
  nav.evidenceId = "ev-1";
  window.history.replaceState({}, "", "/evidence");
  Object.values(mocks).forEach((m) => m.mockReset());
});

describe("LIT-3C Evidence Workspace overview, filters & extraction runs", () => {
  it("renders DB-aggregated overview counts and applies category & status filters", async () => {
    mocks.listProteins.mockResolvedValue({
      items: [makeProtein()],
      total: 1,
      limit: 100,
      offset: 0,
    });
    mocks.getEvidenceSummary.mockResolvedValue(makeSummary());
    mocks.listEvidence.mockResolvedValue({
      items: [makeDetail() as Evidence],
      total: 1,
      limit: 20,
      offset: 0,
    });

    render(<EvidenceExplorerPage />);

    const overview = await screen.findByLabelText("Evidence overview counts");
    expect(await within(overview).findByText("7")).toBeInTheDocument();
    expect(within(overview).getByText("4")).toBeInTheDocument();
    expect(
      within(overview).getByText(/Extraction confidence is automated and separate/i)
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Filter by claim category"), {
      target: { value: "mutation" },
    });
    fireEvent.change(screen.getByLabelText("Filter by verification status"), {
      target: { value: "verified" },
    });

    await waitFor(() => {
      const lastCall = mocks.listEvidence.mock.calls.at(-1)?.[0];
      expect(lastCall).toEqual({
        entity_type: "protein",
        entity_id: "protein-1",
        limit: 20,
        offset: 0,
        claim_category: "mutation",
        verification_status: "verified",
      });
    });
  });

  it("renders Extraction Runs tab with completed and failed run details", async () => {
    mocks.listProteins.mockResolvedValue({
      items: [makeProtein()],
      total: 1,
      limit: 100,
      offset: 0,
    });
    mocks.getEvidenceSummary.mockResolvedValue(makeSummary());
    mocks.listEvidence.mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 });
    mocks.listExtractionRuns.mockResolvedValue({
      items: [
        makeRun(),
        makeRun({
          id: "run-2",
          status: "failed",
          claims_created: 0,
          claims_reused: 0,
          error_code: "NO_FULL_TEXT",
          error_message: "Full text version unavailable.",
        }),
      ],
      total: 2,
      limit: 20,
      offset: 0,
    });

    render(<EvidenceExplorerPage />);
    await screen.findByLabelText("Evidence overview counts");

    fireEvent.click(screen.getByRole("tab", { name: "Extraction Runs" }));

    expect((await screen.findAllByText(/deterministic_rule · 1.0.0/i)).length).toBe(2);
    expect(screen.getByText(/5 created/i)).toBeInTheDocument();
    expect(screen.getByText(/NO_FULL_TEXT:/i)).toBeInTheDocument();
    expect(screen.getByText(/Full text version unavailable\./i)).toBeInTheDocument();
  });
});

describe("LIT-3C Source provenance quote-offset verification", () => {
  it("highlights the quotation in <mark> ONLY when slice(start, end) === quote_text", () => {
    const valid = makeSource();
    const { container } = render(<EvidenceSourcesPanel sources={[valid]} />);

    const mark = container.querySelector("mark");
    expect(mark).not.toBeNull();
    expect(mark?.textContent).toBe("residues 94-312");
  });

  it("disables highlighting and explains mismatch when offsets do not match quote_text", () => {
    const mismatched = makeSource({
      quote_char_start: 0,
      quote_char_end: 15,
    });
    const { container } = render(<EvidenceSourcesPanel sources={[mismatched]} />);

    expect(container.querySelector("mark")).toBeNull();
    expect(
      screen.getByText(/does not exactly match the recorded quotation text/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/“residues 94-312”/i)).toBeInTheDocument();
  });
});

describe("LIT-3C Detail payloads, typed corrections, review actions & 409 recovery", () => {
  it("renders both Original Extracted Payload and Researcher-Corrected Payload with explicit labels", async () => {
    mocks.getEvidence.mockResolvedValue(
      makeDetail({
        corrected_payload: {
          construct_name: "P04637_94_315",
          start_residue: 94,
          end_residue: 315,
          coordinate_system: "uniprot_canonical",
          tags: ["His6"],
          deletions: [],
          original_text: "residues 94-312",
          validation_warnings: [],
        },
        review_history: [
          {
            id: "rev-1",
            entity_type: "evidence",
            entity_id: "ev-1",
            record_type: "annotation",
            previous_status: "unverified",
            review_status: "unverified",
            reviewer: "Dr. Ada",
            review_notes: "Extended C-terminal boundary per Methods Fig S1.",
            reviewed_at: "2026-12-13T02:00:00Z",
          },
        ],
      })
    );

    render(<EvidenceDetailPage />);

    const original = await screen.findByLabelText("Original extracted payload");
    const corrected = screen.getByLabelText("Researcher corrected payload");
    expect(within(original).getByText("312")).toBeInTheDocument();
    expect(within(corrected).getByText("315")).toBeInTheDocument();
    expect(screen.getByText("Corrected by Researcher")).toBeInTheDocument();
    expect(screen.getByText(/Extended C-terminal boundary/i)).toBeInTheDocument();
    expect(screen.getByText(/by Dr. Ada/i)).toBeInTheDocument();
  });

  it("requires confirmation for Verify and sends expected_version", async () => {
    mocks.getEvidence.mockResolvedValue(makeDetail({ version: 2 }));
    mocks.reviewEvidence.mockResolvedValue(
      makeDetail({ version: 3, verification_status: "verified" })
    );

    render(<EvidenceDetailPage />);
    await screen.findByLabelText("Researcher review workflow");

    fireEvent.change(screen.getByLabelText("Verification Decision"), {
      target: { value: "verified" },
    });
    fireEvent.change(screen.getByPlaceholderText(/Dr\. Jane Doe/i), {
      target: { value: "Dr. Curie" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Review & Confirm Submission/i }));

    // Must not submit before confirmation
    expect(mocks.reviewEvidence).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", { name: /Confirm review submission/i });
    expect(within(dialog).getByText(/v2/i)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: /Confirm & Submit Review/i }));

    await waitFor(() =>
      expect(mocks.reviewEvidence).toHaveBeenCalledWith(
        "ev-1",
        {
          expected_version: 2,
          decision: "verified",
          reviewer: "Dr. Curie",
        },
        undefined
      )
    );
    expect(await screen.findByText(/Review saved \(status: verified, version v3\)/i)).toBeInTheDocument();
  });

  it("submits construct correction without explicit decision and does NOT auto-verify", async () => {
    mocks.getEvidence.mockResolvedValue(makeDetail({ version: 0, verification_status: "unverified" }));
    mocks.reviewEvidence.mockResolvedValue(
      makeDetail({
        version: 1,
        verification_status: "unverified",
        corrected_payload: {
          construct_name: "P04637_94_312",
          start_residue: 94,
          end_residue: 315,
          coordinate_system: "uniprot_canonical",
          tags: ["His6"],
          deletions: [],
          original_text: "residues 94-312",
          validation_warnings: [],
        },
      })
    );

    render(<EvidenceDetailPage />);
    await screen.findByLabelText("Researcher review workflow");

    fireEvent.click(screen.getByLabelText(/Attach Typed Structured-Payload Correction/i));
    expect(screen.getByTestId("correction-form-construct")).toBeInTheDocument();
    expect(
      screen.getByText(/preserves the current status \(unverified\) and does not automatically verify/i)
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("End Residue"), { target: { value: "315" } });
    fireEvent.click(screen.getByRole("button", { name: /Review & Confirm Submission/i }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm & Submit Review/i }));

    await waitFor(() => expect(mocks.reviewEvidence).toHaveBeenCalledTimes(1));
    const sentPayload = mocks.reviewEvidence.mock.calls[0]?.[1];
    expect(sentPayload.decision).toBeUndefined();
    expect(sentPayload.corrected_payload.end_residue).toBe(315);
    expect(sentPayload.expected_version).toBe(0);
  });

  it("renders mutation, expression_host, and experimental_condition typed correction forms", async () => {
    // 1. Mutation
    mocks.getEvidence.mockResolvedValueOnce(
      makeDetail({
        claim_category: "mutation",
        structured_payload: {
          wild_type: "R",
          position: 175,
          mutant: "H",
          coordinate_system: "uniprot_canonical",
          original_text: "R175H",
          validation_warnings: [],
        },
      })
    );
    const { unmount } = render(<EvidenceDetailPage />);
    await screen.findByLabelText("Researcher review workflow");
    fireEvent.click(screen.getByLabelText(/Attach Typed Structured-Payload Correction/i));
    expect(screen.getByTestId("correction-form-mutation")).toBeInTheDocument();
    unmount();

    // 2. Expression host
    mocks.getEvidence.mockResolvedValueOnce(
      makeDetail({
        claim_category: "expression_host",
        structured_payload: {
          host_name: "Escherichia coli",
          host_strain: "BL21(DE3)",
          expression_system: "bacterial",
          original_text: "E. coli BL21(DE3)",
        },
      })
    );
    const r2 = render(<EvidenceDetailPage />);
    await screen.findByLabelText("Researcher review workflow");
    fireEvent.click(screen.getByLabelText(/Attach Typed Structured-Payload Correction/i));
    expect(screen.getByTestId("correction-form-expression-host")).toBeInTheDocument();
    r2.unmount();

    // 3. Experimental condition
    mocks.getEvidence.mockResolvedValueOnce(
      makeDetail({
        claim_category: "experimental_condition",
        structured_payload: {
          condition_type: "temperature",
          value: 18,
          unit: "°C",
          associated_construct_or_variant: null,
          original_text: "18 °C",
          validation_warnings: [],
        },
      })
    );
    render(<EvidenceDetailPage />);
    await screen.findByLabelText("Researcher review workflow");
    fireEvent.click(screen.getByLabelText(/Attach Typed Structured-Payload Correction/i));
    expect(screen.getByTestId("correction-form-experimental-condition")).toBeInTheDocument();
  });

  it("handles HTTP 409 REVIEW_CONFLICT by reloading latest version while preserving unsaved draft", async () => {
    mocks.getEvidence
      .mockResolvedValueOnce(makeDetail({ version: 0 }))
      .mockResolvedValueOnce(makeDetail({ version: 1, verification_status: "disputed" }));
    mocks.reviewEvidence.mockRejectedValueOnce(
      new ApiClientError(409, "REVIEW_CONFLICT", "Evidence version mismatch.")
    );

    render(<EvidenceDetailPage />);
    await screen.findByLabelText("Researcher review workflow");

    const notesBox = screen.getByPlaceholderText(/Document rationale/i) as HTMLTextAreaElement;
    fireEvent.change(notesBox, { target: { value: "Important researcher note to preserve" } });
    fireEvent.click(screen.getByRole("button", { name: /Submit Annotation/i }));

    expect(await screen.findByText(/Version Conflict \(HTTP 409 REVIEW_CONFLICT\)/i)).toBeInTheDocument();
    // Unsaved draft preserved after 409
    expect(notesBox.value).toBe("Important researcher note to preserve");

    fireEvent.click(screen.getByRole("button", { name: /Reload latest evidence \(keep my draft\)/i }));

    await waitFor(() =>
      expect(screen.getByText(/Optimistic Lock Version: v1/i)).toBeInTheDocument()
    );
    // Draft STILL preserved after reload!
    expect(notesBox.value).toBe("Important researcher note to preserve");
  });

  it("prevents duplicate submissions while a review request is in flight", async () => {
    let resolveReview!: (value: EvidenceDetail) => void;
    mocks.getEvidence.mockResolvedValue(makeDetail({ version: 0 }));
    mocks.reviewEvidence.mockImplementation(
      () =>
        new Promise<EvidenceDetail>((resolve) => {
          resolveReview = resolve;
        })
    );

    render(<EvidenceDetailPage />);
    await screen.findByLabelText("Researcher review workflow");

    const notesBox = screen.getByPlaceholderText(/Document rationale/i);
    fireEvent.change(notesBox, { target: { value: "Single annotation" } });

    const btn = screen.getByRole("button", { name: /Submit Annotation/i });
    fireEvent.click(btn);
    fireEvent.click(btn);

    expect(mocks.reviewEvidence).toHaveBeenCalledTimes(1);

    resolveReview(makeDetail({ version: 1 }));
    await screen.findByText(/Review saved/i);
  });
});

describe("LIT-3C Audit Corrective Pass (H1, M1, M2, M3, M4, L1)", () => {
  it("H1: preserves notes, decision, and correction draft during loading, failed reload, and successful reload on /evidence master-detail", async () => {
    mocks.listProteins.mockResolvedValue({
      items: [makeProtein()],
      total: 1,
      limit: 100,
      offset: 0,
    });
    mocks.getEvidenceSummary.mockResolvedValue(makeSummary());
    mocks.listEvidence.mockResolvedValue({
      items: [makeDetail({ version: 0 }) as Evidence],
      total: 1,
      limit: 20,
      offset: 0,
    });

    let resolveReload!: (val: EvidenceDetail) => void;
    let rejectFailedReload!: (err: Error) => void;

    mocks.getEvidence
      // Initial inspect load
      .mockResolvedValueOnce(makeDetail({ version: 0, verification_status: "unverified" }))
      // First reload attempt fails
      .mockImplementationOnce(
        () =>
          new Promise<EvidenceDetail>((_, reject) => {
            rejectFailedReload = reject;
          })
      )
      // Second reload attempt succeeds with updated server state (v1, disputed)
      .mockImplementationOnce(
        () =>
          new Promise<EvidenceDetail>((resolve) => {
            resolveReload = resolve;
          })
      );

    mocks.reviewEvidence.mockRejectedValueOnce(
      new ApiClientError(409, "REVIEW_CONFLICT", "Version conflict on server.")
    );

    render(<EvidenceExplorerPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Inspect & Review/i }));
    await screen.findByLabelText("Researcher review workflow");

    // Populate decision + notes + typed correction draft
    const decisionSelect = screen.getByLabelText("Verification Decision") as HTMLSelectElement;
    const notesBox = screen.getByPlaceholderText(/Document rationale/i) as HTMLTextAreaElement;
    fireEvent.change(decisionSelect, { target: { value: "verified" } });
    fireEvent.change(notesBox, { target: { value: "Master-detail unsaved note" } });
    fireEvent.click(screen.getByLabelText(/Attach Typed Structured-Payload Correction/i));
    const endResInput = screen.getByLabelText("End Residue") as HTMLInputElement;
    fireEvent.change(endResInput, { target: { value: "318" } });

    // Trigger confirmation -> submit -> 409 conflict
    fireEvent.click(screen.getByRole("button", { name: /Review & Confirm Submission/i }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm & Submit Review/i }));
    expect(
      await screen.findByText(/Version Conflict \(HTTP 409 REVIEW_CONFLICT\)/i)
    ).toBeInTheDocument();

    // Attempt 1: Reload in progress -> panel MUST stay mounted & draft preserved while loading
    fireEvent.click(
      screen.getByRole("button", { name: /Reload latest evidence \(keep my draft\)/i })
    );
    expect(screen.getByRole("button", { name: /Reloading latest evidence/i })).toBeInTheDocument();
    expect((screen.getByPlaceholderText(/Document rationale/i) as HTMLTextAreaElement).value).toBe(
      "Master-detail unsaved note"
    );
    expect((screen.getByLabelText("End Residue") as HTMLInputElement).value).toBe("318");
    expect((screen.getByLabelText("Verification Decision") as HTMLSelectElement).value).toBe(
      "verified"
    );

    // Reject attempt 1 -> inline reload error shown, draft STILL preserved
    rejectFailedReload(new ApiClientError(503, "SERVICE_UNAVAILABLE", "Temporary outage"));
    expect(await screen.findByText(/Unable to reload latest evidence/i)).toBeInTheDocument();
    expect((screen.getByPlaceholderText(/Document rationale/i) as HTMLTextAreaElement).value).toBe(
      "Master-detail unsaved note"
    );
    expect((screen.getByLabelText("End Residue") as HTMLInputElement).value).toBe("318");

    // Attempt 2: Reload succeeds with fresh server state (v1, disputed)
    fireEvent.click(
      screen.getByRole("button", { name: /Reload latest evidence \(keep my draft\)/i })
    );
    resolveReload(
      makeDetail({
        version: 1,
        verification_status: "disputed",
        extracted_claim: "Updated server claim text at v1.",
      })
    );

    await waitFor(() =>
      expect(screen.getByText(/Optimistic Lock Version: v1/i)).toBeInTheDocument()
    );
    expect(screen.getByText("Updated server claim text at v1.")).toBeInTheDocument();
    // All unsaved local draft fields remain intact alongside updated server evidence
    expect((screen.getByPlaceholderText(/Document rationale/i) as HTMLTextAreaElement).value).toBe(
      "Master-detail unsaved note"
    );
    expect((screen.getByLabelText("End Residue") as HTMLInputElement).value).toBe("318");
    expect((screen.getByLabelText("Verification Decision") as HTMLSelectElement).value).toBe(
      "verified"
    );
  });

  it("H1: handles failed 409 reload gracefully on dedicated /evidence/[evidenceId] without losing draft", async () => {
    mocks.getEvidence
      .mockResolvedValueOnce(makeDetail({ version: 0 }))
      .mockRejectedValueOnce(new ApiClientError(502, "BAD_GATEWAY", "Upstream unavailable"))
      .mockResolvedValueOnce(makeDetail({ version: 2, verification_status: "rejected" }));
    mocks.reviewEvidence.mockRejectedValueOnce(
      new ApiClientError(409, "REVIEW_CONFLICT", "Stale version.")
    );

    render(<EvidenceDetailPage />);
    await screen.findByLabelText("Researcher review workflow");

    const notesBox = screen.getByPlaceholderText(/Document rationale/i) as HTMLTextAreaElement;
    fireEvent.change(notesBox, { target: { value: "Detail page preserved note" } });
    fireEvent.click(screen.getByRole("button", { name: /Submit Annotation/i }));
    await screen.findByText(/Version Conflict \(HTTP 409 REVIEW_CONFLICT\)/i);

    fireEvent.click(
      screen.getByRole("button", { name: /Reload latest evidence \(keep my draft\)/i })
    );
    expect(await screen.findByText(/Unable to reload latest evidence/i)).toBeInTheDocument();
    expect(notesBox.value).toBe("Detail page preserved note");

    fireEvent.click(
      screen.getByRole("button", { name: /Reload latest evidence \(keep my draft\)/i })
    );
    await waitFor(() =>
      expect(screen.getByText(/Optimistic Lock Version: v2/i)).toBeInTheDocument()
    );
    expect(notesBox.value).toBe("Detail page preserved note");
  });

  it("M1: selects the protein specified by ?entity_type=protein&entity_id= when not first in list", async () => {
    window.history.replaceState({}, "", "/evidence?entity_type=protein&entity_id=protein-2");
    mocks.listProteins.mockResolvedValue({
      items: [
        makeProtein({ id: "protein-1", accession: "P04637", name: "p53" }),
        makeProtein({ id: "protein-2", accession: "P69905", name: "Hemoglobin alpha" }),
      ],
      total: 2,
      limit: 100,
      offset: 0,
    });
    mocks.getEvidenceSummary.mockResolvedValue(makeSummary({ entity_id: "protein-2" }));
    mocks.listEvidence.mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 });

    render(<EvidenceExplorerPage />);

    const select = (await screen.findByLabelText("Select protein")) as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe("protein-2"));
    expect(mocks.listEvidence).toHaveBeenCalledWith(
      expect.objectContaining({ entity_type: "protein", entity_id: "protein-2" }),
      expect.anything()
    );
  });

  it("M2: renders and filters by the 'Other' category count in EvidenceSummaryBar", async () => {
    mocks.listProteins.mockResolvedValue({
      items: [makeProtein()],
      total: 1,
      limit: 100,
      offset: 0,
    });
    mocks.getEvidenceSummary.mockResolvedValue(
      makeSummary({
        total: 9,
        by_claim_category: {
          construct: 2,
          mutation: 2,
          expression_host: 2,
          experimental_condition: 1,
          other: 2,
        },
      })
    );
    mocks.listEvidence.mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 });

    render(<EvidenceExplorerPage />);
    const overview = await screen.findByLabelText("Evidence overview counts");
    expect(await within(overview).findByText("9")).toBeInTheDocument();

    const otherBtn = within(overview).getByRole("button", { name: /Other/i });
    expect(within(otherBtn).getByText("2")).toBeInTheDocument();
    fireEvent.click(otherBtn);

    await waitFor(() =>
      expect(mocks.listEvidence).toHaveBeenLastCalledWith(
        expect.objectContaining({ claim_category: "other" }),
        expect.anything()
      )
    );
  });

  it("M3: paginates extraction runs (>20 runs), enforces boundaries, and resets offset on protein change", async () => {
    mocks.listProteins.mockResolvedValue({
      items: [
        makeProtein({ id: "protein-1", accession: "P04637", name: "p53" }),
        makeProtein({ id: "protein-2", accession: "P69905", name: "Hemoglobin alpha" }),
      ],
      total: 2,
      limit: 100,
      offset: 0,
    });
    mocks.getEvidenceSummary.mockResolvedValue(makeSummary());
    mocks.listEvidence.mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 });

    const page1Runs = Array.from({ length: 20 }, (_, idx) => makeRun({ id: `run-${idx + 1}` }));
    const page2Runs = Array.from({ length: 5 }, (_, idx) => makeRun({ id: `run-${idx + 21}` }));

    mocks.listExtractionRuns
      .mockResolvedValueOnce({ items: page1Runs, total: 25, limit: 20, offset: 0 })
      .mockResolvedValueOnce({ items: page2Runs, total: 25, limit: 20, offset: 20 })
      .mockResolvedValueOnce({ items: [makeRun({ id: "run-p2-1" })], total: 1, limit: 20, offset: 0 });

    render(<EvidenceExplorerPage />);
    await screen.findByLabelText("Evidence overview counts");

    fireEvent.click(screen.getByRole("tab", { name: "Extraction Runs" }));
    expect(await screen.findByText("Showing 1–20 of 25")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Previous runs/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Next runs/i })).not.toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Next runs/i }));
    expect(await screen.findByText("Showing 21–25 of 25")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Previous runs/i })).not.toBeDisabled();
    expect(screen.getByRole("button", { name: /Next runs/i })).toBeDisabled();

    // Switching protein resets runs pagination to offset 0
    fireEvent.change(screen.getByLabelText("Select protein"), {
      target: { value: "protein-2" },
    });
    await waitFor(() =>
      expect(mocks.listExtractionRuns).toHaveBeenLastCalledWith(
        "protein-2",
        20,
        0,
        expect.anything()
      )
    );
  });

  it("M4: maintains a single h1 on /evidence with embedded detail as h2, and h1 on /evidence/[evidenceId]", async () => {
    mocks.listProteins.mockResolvedValue({
      items: [makeProtein()],
      total: 1,
      limit: 100,
      offset: 0,
    });
    mocks.getEvidenceSummary.mockResolvedValue(makeSummary());
    mocks.listEvidence.mockResolvedValue({
      items: [makeDetail() as Evidence],
      total: 1,
      limit: 20,
      offset: 0,
    });
    mocks.getEvidence.mockResolvedValue(makeDetail());

    const { unmount } = render(<EvidenceExplorerPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Inspect & Review/i }));
    await screen.findByLabelText("Researcher review workflow");

    const h1sOnExplorer = screen.getAllByRole("heading", { level: 1 });
    expect(h1sOnExplorer).toHaveLength(1);
    expect(h1sOnExplorer[0]).toHaveTextContent("Experimental Evidence Explorer");
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Construct spanning residues 94-312 with His6 tag.",
      })
    ).toBeInTheDocument();
    unmount();

    // Standalone detail page renders claim title as h1
    render(<EvidenceDetailPage />);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Construct spanning residues 94-312 with His6 tag.",
      })
    ).toBeInTheDocument();
  });

  it("L1: Escape key cancels pending confirmation without submitting and preserves draft", async () => {
    mocks.getEvidence.mockResolvedValue(makeDetail({ version: 0 }));

    render(<EvidenceDetailPage />);
    await screen.findByLabelText("Researcher review workflow");

    const notesBox = screen.getByPlaceholderText(/Document rationale/i) as HTMLTextAreaElement;
    fireEvent.change(screen.getByLabelText("Verification Decision"), {
      target: { value: "rejected" },
    });
    fireEvent.change(notesBox, { target: { value: "Keep this note after Escape" } });

    fireEvent.click(screen.getByRole("button", { name: /Review & Confirm Submission/i }));
    expect(screen.getByRole("dialog", { name: /Confirm review submission/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: /Confirm review submission/i })
      ).not.toBeInTheDocument()
    );
    expect(mocks.reviewEvidence).not.toHaveBeenCalled();
    expect(notesBox.value).toBe("Keep this note after Escape");
    expect((screen.getByLabelText("Verification Decision") as HTMLSelectElement).value).toBe(
      "rejected"
    );
  });
});
