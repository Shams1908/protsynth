import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import BatchPage from "@/app/batch/page";
import { ApiClientError } from "@/services/api-client";
import type { BatchItem, BatchJob, BatchJobDetail } from "@/types/api";

const mocks = vi.hoisted(() => ({
  listBatches: vi.fn(),
  getBatch: vi.fn(),
  createBatch: vi.fn(),
  retryBatch: vi.fn(),
  cancelBatch: vi.fn(),
}));

vi.mock("@/services/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/api-client")>();
  return { ...actual, apiClient: mocks };
});

function makeJob(overrides: Partial<BatchJob> = {}): BatchJob {
  return {
    id: "batch-1",
    job_type: "protein_ingestion",
    status: "completed_with_errors",
    total_items: 2,
    completed_items: 1,
    failed_items: 1,
    skipped_items: 0,
    progress: 1,
    cancel_requested: false,
    error_message: null,
    created_at: "2026-01-01T00:00:00Z",
    started_at: "2026-01-01T00:00:01Z",
    completed_at: "2026-01-01T00:00:02Z",
    ...overrides,
  };
}

function makeItem(overrides: Partial<BatchItem> = {}): BatchItem {
  return {
    id: "item-1",
    sequence_index: 0,
    item_key: "P69905",
    status: "completed",
    attempts: 1,
    retryable: false,
    input_payload: { accession: "P69905" },
    result_payload: { protein_id: "protein-1", ingestion_status: "created" },
    error_code: null,
    error_message: null,
    created_at: "2026-01-01T00:00:00Z",
    started_at: "2026-01-01T00:00:01Z",
    finished_at: "2026-01-01T00:00:01Z",
    ...overrides,
  };
}

function makeDetail(overrides: Partial<BatchJobDetail> = {}): BatchJobDetail {
  return {
    ...makeJob(),
    items: [
      makeItem(),
      makeItem({
        id: "item-2",
        sequence_index: 1,
        item_key: "MISSING",
        status: "failed",
        retryable: true,
        result_payload: null,
        error_code: "UPSTREAM_TIMEOUT",
        error_message: "The item could not be processed.",
      }),
    ],
    ...overrides,
  };
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.listBatches.mockResolvedValue({ items: [makeJob()], total: 1, limit: 20, offset: 0 });
  mocks.getBatch.mockResolvedValue(makeDetail());
});

describe("BL-13 batch processing", () => {
  it("submits a batch and renders persisted progress and item outcomes", async () => {
    mocks.createBatch.mockResolvedValue(makeJob({ id: "batch-2" }));

    render(<BatchPage />);

    await screen.findByLabelText("Batch accessions");
    fireEvent.change(screen.getByLabelText("Batch accessions"), {
      target: { value: "P69905\nP01308" },
    });
    fireEvent.click(screen.getByRole("button", { name: /submit batch/i }));

    await waitFor(() =>
      expect(mocks.createBatch).toHaveBeenCalledWith({
        job_type: "protein_ingestion",
        items: [{ accession: "P69905" }, { accession: "P01308" }],
        idempotency_key: null,
      })
    );
    await waitFor(() =>
      expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100")
    );
    expect(screen.getAllByText("completed_with_errors").length).toBeGreaterThan(0);
    expect(
      await screen.findByText("UPSTREAM_TIMEOUT: The item could not be processed.")
    ).toBeInTheDocument();
    expect(await screen.findByText(/created • protein/)).toBeInTheDocument();
  });

  it("skips duplicates in the client preview", async () => {
    render(<BatchPage />);
    await screen.findByLabelText("Batch accessions");
    fireEvent.change(screen.getByLabelText("Batch accessions"), {
      target: { value: "P69905\np69905" },
    });
    expect(screen.getByText(/1 duplicate\(s\) will be skipped/)).toBeInTheDocument();
  });

  it("retries eligible failed items", async () => {
    mocks.retryBatch.mockResolvedValue(makeJob({ status: "running" }));

    render(<BatchPage />);

    const retryButton = await screen.findByRole("button", { name: /retry failed/i });
    fireEvent.click(retryButton);
    await waitFor(() => expect(mocks.retryBatch).toHaveBeenCalledWith("batch-1"));
  });

  it("cancels a queued job", async () => {
    mocks.listBatches.mockResolvedValue({
      items: [makeJob({ status: "queued", progress: 0, completed_items: 0, failed_items: 0 })],
      total: 1,
      limit: 20,
      offset: 0,
    });
    mocks.getBatch.mockResolvedValue(
      makeDetail({
        status: "queued",
        progress: 0,
        completed_items: 0,
        failed_items: 0,
        completed_at: null,
        items: [makeItem({ status: "pending", attempts: 0, result_payload: null })],
      })
    );
    mocks.cancelBatch.mockResolvedValue(makeJob({ status: "cancelled" }));

    render(<BatchPage />);

    const cancelButton = await screen.findByRole("button", { name: /^cancel$/i });
    fireEvent.click(cancelButton);
    await waitFor(() => expect(mocks.cancelBatch).toHaveBeenCalledWith("batch-1"));
  });

  it("shows an honest empty state with no batch history", async () => {
    mocks.listBatches.mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 });
    render(<BatchPage />);
    expect(await screen.findByText(/No batch jobs have been submitted/i)).toBeInTheDocument();
  });

  it("shows an error and retries the batch history", async () => {
    mocks.listBatches
      .mockRejectedValueOnce(new ApiClientError(503, "HTTP_ERROR", "Batch service down"))
      .mockResolvedValueOnce({ items: [makeJob()], total: 1, limit: 20, offset: 0 });

    render(<BatchPage />);

    expect(await screen.findByText("Batch service down")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("completed_with_errors")).toBeInTheDocument();
  });
});