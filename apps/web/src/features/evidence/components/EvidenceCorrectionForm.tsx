"use client";

import type { ClaimCategory, CoordinateSystem } from "@/types/api";

const COORDINATE_SYSTEMS: Array<{ value: CoordinateSystem; label: string }> = [
  { value: "uniprot_canonical", label: "UniProt Canonical" },
  { value: "construct_relative", label: "Construct Relative" },
  { value: "pdb_author", label: "PDB Author" },
  { value: "pdb_label", label: "PDB Label" },
];

const VALID_AA = new Set("ACDEFGHIKLMNPQRSTVWY*".split(""));

export interface CorrectionDraft {
  // construct
  construct_name: string;
  start_residue: string;
  end_residue: string;
  coordinate_system: string;
  tags: string;
  deletions: string;
  // mutation
  wild_type: string;
  position: string;
  mutant: string;
  // expression_host
  host_name: string;
  host_strain: string;
  expression_system: string;
  // experimental_condition
  condition_type: string;
  value: string;
  unit: string;
  associated_construct_or_variant: string;
  // shared
  original_text: string;
  validation_warnings: string[];
  // fallback for "other" / legacy
  rawJson: string;
}

function asString(val: unknown): string {
  if (val === null || val === undefined) return "";
  return String(val);
}

function asStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.map((v) => String(v)).filter((v) => v.length > 0);
}

export function createCorrectionDraft(
  basePayload: Record<string, unknown> | null | undefined,
  fallbackOriginalText: string
): CorrectionDraft {
  const p = basePayload ?? {};
  const originalText = asString(p.original_text) || fallbackOriginalText || "";
  return {
    construct_name: asString(p.construct_name),
    start_residue: asString(p.start_residue),
    end_residue: asString(p.end_residue),
    coordinate_system: asString(p.coordinate_system),
    tags: asStringArray(p.tags).join(", "),
    deletions: asStringArray(p.deletions).join(", "),
    wild_type: asString(p.wild_type),
    position: asString(p.position),
    mutant: asString(p.mutant),
    host_name: asString(p.host_name),
    host_strain: asString(p.host_strain),
    expression_system: asString(p.expression_system),
    condition_type: asString(p.condition_type),
    value: asString(p.value),
    unit: asString(p.unit),
    associated_construct_or_variant: asString(p.associated_construct_or_variant),
    original_text: originalText,
    validation_warnings: asStringArray(p.validation_warnings),
    rawJson: JSON.stringify(p, null, 2),
  };
}

function parseCommaList(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function buildValidatedCorrectedPayload(
  category: ClaimCategory | null | undefined,
  draft: CorrectionDraft
): { ok: true; payload: Record<string, unknown> } | { ok: false; error: string } {
  const originalText = draft.original_text.trim();

  if (category === "construct") {
    if (!originalText) {
      return { ok: false, error: "original_text is required for construct corrections." };
    }
    const startTrim = draft.start_residue.trim();
    const endTrim = draft.end_residue.trim();
    const startNum = startTrim ? Number.parseInt(startTrim, 10) : null;
    const endNum = endTrim ? Number.parseInt(endTrim, 10) : null;

    if (startTrim && (Number.isNaN(startNum) || (startNum ?? 0) <= 0)) {
      return { ok: false, error: "start_residue must be a positive integer." };
    }
    if (endTrim && (Number.isNaN(endNum) || (endNum ?? 0) <= 0)) {
      return { ok: false, error: "end_residue must be a positive integer." };
    }
    if (startNum !== null && endNum !== null && endNum < startNum) {
      return { ok: false, error: "end_residue must be greater than or equal to start_residue." };
    }
    const coord = draft.coordinate_system.trim() || null;
    if ((startNum !== null || endNum !== null) && !coord) {
      return {
        ok: false,
        error: "coordinate_system is required when start_residue or end_residue is supplied.",
      };
    }

    return {
      ok: true,
      payload: {
        construct_name: draft.construct_name.trim() || null,
        start_residue: startNum,
        end_residue: endNum,
        coordinate_system: coord,
        tags: parseCommaList(draft.tags),
        deletions: parseCommaList(draft.deletions),
        original_text: originalText,
        validation_warnings: draft.validation_warnings,
      },
    };
  }

  if (category === "mutation") {
    if (!originalText) {
      return { ok: false, error: "original_text is required for mutation corrections." };
    }
    const wt = draft.wild_type.trim().toUpperCase();
    const mut = draft.mutant.trim().toUpperCase();
    const pos = Number.parseInt(draft.position.trim(), 10);
    const coord = draft.coordinate_system.trim();

    if (wt.length !== 1 || !VALID_AA.has(wt) || wt === "*") {
      return { ok: false, error: "wild_type must be a valid single-letter amino acid (not *)." };
    }
    if (mut.length !== 1 || !VALID_AA.has(mut)) {
      return { ok: false, error: "mutant must be a valid single-letter amino acid or *." };
    }
    if (wt === mut) {
      return { ok: false, error: "wild_type and mutant amino acids must differ." };
    }
    if (Number.isNaN(pos) || pos <= 0) {
      return { ok: false, error: "position must be a positive integer." };
    }
    if (!coord) {
      return { ok: false, error: "coordinate_system is required for mutation corrections." };
    }

    return {
      ok: true,
      payload: {
        wild_type: wt,
        position: pos,
        mutant: mut,
        coordinate_system: coord,
        original_text: originalText,
        validation_warnings: draft.validation_warnings,
      },
    };
  }

  if (category === "expression_host") {
    const hostName = draft.host_name.trim();
    if (!hostName) {
      return { ok: false, error: "host_name is required for expression host corrections." };
    }
    if (!originalText) {
      return { ok: false, error: "original_text is required for expression host corrections." };
    }

    return {
      ok: true,
      payload: {
        host_name: hostName,
        host_strain: draft.host_strain.trim() || null,
        expression_system: draft.expression_system.trim() || null,
        original_text: originalText,
      },
    };
  }

  if (category === "experimental_condition") {
    const conditionType = draft.condition_type.trim();
    const valueRaw = draft.value.trim();
    const unit = draft.unit.trim();
    if (!conditionType) {
      return {
        ok: false,
        error: "condition_type is required for experimental condition corrections.",
      };
    }
    if (!valueRaw) {
      return { ok: false, error: "value is required for experimental condition corrections." };
    }
    if (!unit) {
      return { ok: false, error: "unit is required for experimental condition corrections." };
    }
    if (!originalText) {
      return {
        ok: false,
        error: "original_text is required for experimental condition corrections.",
      };
    }

    const numericVal = Number(valueRaw);
    const parsedValue: number | string =
      !Number.isNaN(numericVal) && valueRaw !== "" ? numericVal : valueRaw;

    return {
      ok: true,
      payload: {
        condition_type: conditionType,
        value: parsedValue,
        unit,
        associated_construct_or_variant: draft.associated_construct_or_variant.trim() || null,
        original_text: originalText,
        validation_warnings: draft.validation_warnings,
      },
    };
  }

  // Fallback for "other" or uncategorized records: parse JSON object without discarding keys
  try {
    const parsed: unknown = JSON.parse(draft.rawJson);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return { ok: false, error: "Corrected payload must be a valid JSON object." };
    }
    return { ok: true, payload: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, error: "Corrected payload JSON could not be parsed." };
  }
}

interface EvidenceCorrectionFormProps {
  category: ClaimCategory | null | undefined;
  draft: CorrectionDraft;
  onChange: (next: CorrectionDraft) => void;
  disabled?: boolean;
}

const INPUT_CLASS =
  "h-9 w-full rounded border border-[#282B31] bg-[#0B0B0B] px-2.5 font-mono text-xs text-zinc-100 placeholder-zinc-600 focus:border-[#DFFF00]/65 focus:outline-none disabled:opacity-50";

export function EvidenceCorrectionForm({
  category,
  draft,
  onChange,
  disabled = false,
}: EvidenceCorrectionFormProps) {
  const update = <K extends keyof CorrectionDraft>(key: K, value: CorrectionDraft[K]) => {
    onChange({ ...draft, [key]: value });
  };

  if (category === "construct") {
    return (
      <div className="grid gap-3 sm:grid-cols-2" data-testid="correction-form-construct">
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          <span className="font-mono text-[10px] uppercase text-zinc-500">Construct Name</span>
          <input
            type="text"
            value={draft.construct_name}
            onChange={(e) => update("construct_name", e.target.value)}
            disabled={disabled}
            placeholder="e.g. P04637_94_312"
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          <span className="font-mono text-[10px] uppercase text-zinc-500">Coordinate System</span>
          <select
            aria-label="Coordinate System"
            value={draft.coordinate_system}
            onChange={(e) => update("coordinate_system", e.target.value)}
            disabled={disabled}
            className={INPUT_CLASS}
          >
            <option value="">None (only if no residue boundaries)</option>
            {COORDINATE_SYSTEMS.map((cs) => (
              <option key={cs.value} value={cs.value}>
                {cs.label} ({cs.value})
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          <span className="font-mono text-[10px] uppercase text-zinc-500">Start Residue</span>
          <input
            type="number"
            min={1}
            value={draft.start_residue}
            onChange={(e) => update("start_residue", e.target.value)}
            disabled={disabled}
            placeholder="e.g. 94"
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          <span className="font-mono text-[10px] uppercase text-zinc-500">End Residue</span>
          <input
            type="number"
            min={1}
            value={draft.end_residue}
            onChange={(e) => update("end_residue", e.target.value)}
            disabled={disabled}
            placeholder="e.g. 312"
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          <span className="font-mono text-[10px] uppercase text-zinc-500">
            Tags (comma-separated)
          </span>
          <input
            type="text"
            value={draft.tags}
            onChange={(e) => update("tags", e.target.value)}
            disabled={disabled}
            placeholder="e.g. His6, TEV"
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          <span className="font-mono text-[10px] uppercase text-zinc-500">
            Deletions (comma-separated)
          </span>
          <input
            type="text"
            value={draft.deletions}
            onChange={(e) => update("deletions", e.target.value)}
            disabled={disabled}
            placeholder="e.g. delta1-20"
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400 sm:col-span-2">
          <span className="font-mono text-[10px] uppercase text-zinc-500">
            Original Text (Required)
          </span>
          <input
            type="text"
            value={draft.original_text}
            onChange={(e) => update("original_text", e.target.value)}
            disabled={disabled}
            className={INPUT_CLASS}
          />
        </label>
      </div>
    );
  }

  if (category === "mutation") {
    return (
      <div className="grid gap-3 sm:grid-cols-3" data-testid="correction-form-mutation">
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          <span className="font-mono text-[10px] uppercase text-zinc-500">Wild Type AA</span>
          <input
            type="text"
            maxLength={1}
            value={draft.wild_type}
            onChange={(e) => update("wild_type", e.target.value.toUpperCase())}
            disabled={disabled}
            placeholder="e.g. R"
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          <span className="font-mono text-[10px] uppercase text-zinc-500">Position</span>
          <input
            type="number"
            min={1}
            value={draft.position}
            onChange={(e) => update("position", e.target.value)}
            disabled={disabled}
            placeholder="e.g. 175"
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          <span className="font-mono text-[10px] uppercase text-zinc-500">Mutant AA</span>
          <input
            type="text"
            maxLength={1}
            value={draft.mutant}
            onChange={(e) => update("mutant", e.target.value.toUpperCase())}
            disabled={disabled}
            placeholder="e.g. H"
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400 sm:col-span-3">
          <span className="font-mono text-[10px] uppercase text-zinc-500">
            Coordinate System (Required)
          </span>
          <select
            aria-label="Coordinate System"
            value={draft.coordinate_system}
            onChange={(e) => update("coordinate_system", e.target.value)}
            disabled={disabled}
            className={INPUT_CLASS}
          >
            <option value="">Select coordinate system...</option>
            {COORDINATE_SYSTEMS.map((cs) => (
              <option key={cs.value} value={cs.value}>
                {cs.label} ({cs.value})
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400 sm:col-span-3">
          <span className="font-mono text-[10px] uppercase text-zinc-500">
            Original Text (Required)
          </span>
          <input
            type="text"
            value={draft.original_text}
            onChange={(e) => update("original_text", e.target.value)}
            disabled={disabled}
            className={INPUT_CLASS}
          />
        </label>
      </div>
    );
  }

  if (category === "expression_host") {
    return (
      <div className="grid gap-3 sm:grid-cols-2" data-testid="correction-form-expression-host">
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          <span className="font-mono text-[10px] uppercase text-zinc-500">
            Host Name (Required)
          </span>
          <input
            type="text"
            value={draft.host_name}
            onChange={(e) => update("host_name", e.target.value)}
            disabled={disabled}
            placeholder="e.g. Escherichia coli"
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          <span className="font-mono text-[10px] uppercase text-zinc-500">Host Strain</span>
          <input
            type="text"
            value={draft.host_strain}
            onChange={(e) => update("host_strain", e.target.value)}
            disabled={disabled}
            placeholder="e.g. BL21(DE3)"
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400 sm:col-span-2">
          <span className="font-mono text-[10px] uppercase text-zinc-500">Expression System</span>
          <input
            type="text"
            value={draft.expression_system}
            onChange={(e) => update("expression_system", e.target.value)}
            disabled={disabled}
            placeholder="e.g. bacterial"
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400 sm:col-span-2">
          <span className="font-mono text-[10px] uppercase text-zinc-500">
            Original Text (Required)
          </span>
          <input
            type="text"
            value={draft.original_text}
            onChange={(e) => update("original_text", e.target.value)}
            disabled={disabled}
            className={INPUT_CLASS}
          />
        </label>
      </div>
    );
  }

  if (category === "experimental_condition") {
    return (
      <div
        className="grid gap-3 sm:grid-cols-3"
        data-testid="correction-form-experimental-condition"
      >
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          <span className="font-mono text-[10px] uppercase text-zinc-500">
            Condition Type (Required)
          </span>
          <input
            type="text"
            value={draft.condition_type}
            onChange={(e) => update("condition_type", e.target.value)}
            disabled={disabled}
            placeholder="e.g. temperature"
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          <span className="font-mono text-[10px] uppercase text-zinc-500">Value (Required)</span>
          <input
            type="text"
            value={draft.value}
            onChange={(e) => update("value", e.target.value)}
            disabled={disabled}
            placeholder="e.g. 18"
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          <span className="font-mono text-[10px] uppercase text-zinc-500">Unit (Required)</span>
          <input
            type="text"
            value={draft.unit}
            onChange={(e) => update("unit", e.target.value)}
            disabled={disabled}
            placeholder="e.g. °C or mM"
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400 sm:col-span-3">
          <span className="font-mono text-[10px] uppercase text-zinc-500">
            Associated Construct or Variant
          </span>
          <input
            type="text"
            value={draft.associated_construct_or_variant}
            onChange={(e) => update("associated_construct_or_variant", e.target.value)}
            disabled={disabled}
            placeholder="Optional construct/variant label"
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-zinc-400 sm:col-span-3">
          <span className="font-mono text-[10px] uppercase text-zinc-500">
            Original Text (Required)
          </span>
          <input
            type="text"
            value={draft.original_text}
            onChange={(e) => update("original_text", e.target.value)}
            disabled={disabled}
            className={INPUT_CLASS}
          />
        </label>
      </div>
    );
  }

  return (
    <label className="flex flex-col gap-1 text-xs text-zinc-400" data-testid="correction-form-other">
      <span className="font-mono text-[10px] uppercase text-zinc-500">
        Structured Payload JSON (preserves all keys)
      </span>
      <textarea
        rows={6}
        value={draft.rawJson}
        onChange={(e) => update("rawJson", e.target.value)}
        disabled={disabled}
        className="w-full rounded border border-[#282B31] bg-[#0B0B0B] p-2.5 font-mono text-xs text-zinc-100 focus:border-[#DFFF00]/65 focus:outline-none disabled:opacity-50"
      />
    </label>
  );
}
