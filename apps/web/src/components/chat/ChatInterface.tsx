"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Database, Info, RotateCcw, Sparkles } from "lucide-react";

import { ChatInput } from "@/components/chat/ChatInput";
import { ChatMessage } from "@/components/chat/ChatMessage";
import {
  DEMO_PROTEIN_CATALOG,
  INITIAL_MOCK_CHAT_MESSAGES,
  SUGGESTED_CHAT_QUESTIONS,
} from "@/data/mock-proteins";
import { env } from "@/lib/env";
import type { ChatMessageItem, ProteinCatalogItem } from "@/types/protsynth";

function buildDeterministicMockReply(
  question: string,
  activeTarget: ProteinCatalogItem
): Omit<ChatMessageItem, "id" | "timestamp"> {
  const q = question.toLowerCase();

  if (q.includes("compare")) {
    const secondTarget =
      DEMO_PROTEIN_CATALOG.find((p) => p.id !== activeTarget.id) ?? DEMO_PROTEIN_CATALOG[1]!;
    return {
      role: "assistant",
      isMockResponse: true,
      content:
        `**Mock Structural Comparison — ${activeTarget.pdbId} vs. ${secondTarget.pdbId}:**\n\n` +
        `1. **${activeTarget.shortName} (PDB: ${activeTarget.pdbId}):** ${activeTarget.molecularWeightKda} kDa (${activeTarget.chains.length} chains, ${activeTarget.experimentalMethod}). ${activeTarget.functionSummary}\n` +
        `2. **${secondTarget.shortName} (PDB: ${secondTarget.pdbId}):** ${secondTarget.molecularWeightKda} kDa (${secondTarget.chains.length} chains, ${secondTarget.experimentalMethod}). ${secondTarget.functionSummary}\n\n` +
        `*(Note: Live cross-protein BioPython sequence alignment and Agnes 3.0 Flash backend synthesis are not yet connected; displaying deterministic mock preview.)*`,
      structurePreview: {
        proteinId: activeTarget.id,
        pdbId: activeTarget.pdbId,
        uniprotId: activeTarget.uniprotId,
        name: activeTarget.name,
        organism: activeTarget.organism,
        highlightRegion: `${activeTarget.chains.length} Chains • Comparative Target A`,
        chainsLabel: activeTarget.chains.map((c) => `Chain ${c.chainId}`).join(", "),
      },
      citations: [
        { source: "RCSB PDB", identifier: activeTarget.pdbId },
        { source: "RCSB PDB", identifier: secondTarget.pdbId },
      ],
    };
  }

  if (q.includes("secondary") || q.includes("helix") || q.includes("sheet") || q.includes("fold")) {
    const motifs = activeTarget.secondaryStructures
      .map((s) => `• **[${s.type}] ${s.label}** (${s.range}, Chain ${s.chainId}): ${s.notes}`)
      .join("\n");

    return {
      role: "assistant",
      isMockResponse: true,
      content:
        `**Secondary Structure Topology for ${activeTarget.name} (PDB: ${activeTarget.pdbId}):**\n\n` +
        `${motifs}\n\n` +
        `All chains are color-coded in the 3D workstation viewer for visual inspection.`,
      structurePreview: {
        proteinId: activeTarget.id,
        pdbId: activeTarget.pdbId,
        uniprotId: activeTarget.uniprotId,
        name: activeTarget.name,
        organism: activeTarget.organism,
        highlightRegion: activeTarget.secondaryStructures[0]?.label ?? "Core Secondary Fold",
        chainsLabel: `${activeTarget.chains.length} Chains (${activeTarget.sequenceLength} residues)`,
      },
      citations: [
        { source: "RCSB PDB", identifier: activeTarget.pdbId },
        { source: "UniProtKB", identifier: activeTarget.uniprotId },
      ],
    };
  }

  if (q.includes("binding") || q.includes("pocket") || q.includes("site") || q.includes("catalytic")) {
    const sites = activeTarget.catalyticOrBindingSites
      .map((site) => `• **${site.label}** (${site.residues}, Chain ${site.chainId}): ${site.description}`)
      .join("\n");

    return {
      role: "assistant",
      isMockResponse: true,
      content:
        `**Key Binding & Functional Regions in ${activeTarget.shortName} (${activeTarget.pdbId}):**\n\n` +
        `${sites}`,
      structurePreview: {
        proteinId: activeTarget.id,
        pdbId: activeTarget.pdbId,
        uniprotId: activeTarget.uniprotId,
        name: activeTarget.name,
        organism: activeTarget.organism,
        highlightRegion: activeTarget.catalyticOrBindingSites[0]?.label ?? "Functional Pocket",
        chainsLabel: `${activeTarget.chains.length} Chains`,
      },
      citations: [{ source: "RCSB PDB", identifier: activeTarget.pdbId }],
    };
  }

  // Default function / general overview response
  return {
    role: "assistant",
    isMockResponse: true,
    content:
      `**Functional Summary — ${activeTarget.name} (PDB: ${activeTarget.pdbId}):**\n\n` +
      `${activeTarget.description}\n\n` +
      `• **Organism:** ${activeTarget.organism}\n` +
      `• **Molecular Weight:** ${activeTarget.molecularWeightKda} kDa (${activeTarget.sequenceLength} aa)\n` +
      `• **Biological Processes:** ${activeTarget.biologicalProcess.join(", ")}.`,
    structurePreview: {
      proteinId: activeTarget.id,
      pdbId: activeTarget.pdbId,
      uniprotId: activeTarget.uniprotId,
      name: activeTarget.name,
      organism: activeTarget.organism,
      highlightRegion: activeTarget.chains[0]?.region ?? "Quaternary Assembly",
      chainsLabel: `${activeTarget.chains.length} Chains`,
    },
    citations: [
      { source: "UniProtKB", identifier: activeTarget.uniprotId },
      { source: "RCSB PDB", identifier: activeTarget.pdbId },
    ],
  };
}

export function ChatInterface() {
  const [selectedTarget, setSelectedTarget] = useState<ProteinCatalogItem>(
    DEMO_PROTEIN_CATALOG[0]!
  );
  const [messages, setMessages] = useState<ChatMessageItem[]>(
    INITIAL_MOCK_CHAT_MESSAGES
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const bottomAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomAnchorRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isGenerating]);

  const handleSendMessage = (content: string) => {
    const nowTime = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });

    const userMsg: ChatMessageItem = {
      id: `user-${Date.now()}`,
      role: "user",
      content,
      timestamp: nowTime,
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsGenerating(true);

    // Simulate clean async response cycle prepared for future `/api/v1` AI endpoint wiring
    window.setTimeout(() => {
      const replyData = buildDeterministicMockReply(content, selectedTarget);
      const assistantMsg: ChatMessageItem = {
        id: `assistant-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }),
        ...replyData,
      };
      setMessages((prev) => [...prev, assistantMsg]);
      setIsGenerating(false);
    }, 520);
  };

  const handleResetConversation = () => {
    setMessages(INITIAL_MOCK_CHAT_MESSAGES);
    setIsGenerating(false);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#050505] lg:h-full lg:flex-row lg:overflow-hidden">
      {/* Compact Left Context / Target Sidebar Panel */}
      <aside
        aria-label="Chat Target Context Sidebar"
        className="flex w-full shrink-0 flex-col border-b border-[#1E2127] bg-[#090909] p-4 lg:h-full lg:w-72 lg:border-b-0 lg:border-r"
      >
        <div className="flex items-center justify-between border-b border-[#1C1F24] pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#DFFF00]" aria-hidden="true" />
            <h1 className="text-xs font-semibold uppercase tracking-wider text-white">
              Protein Copilot
            </h1>
          </div>
          <button
            type="button"
            onClick={handleResetConversation}
            title="Reset conversation history"
            className="inline-flex items-center gap-1 rounded border border-[#272A30] bg-[#121316] px-2 py-1 font-mono text-[10px] text-zinc-300 hover:border-zinc-500 hover:text-white"
          >
            <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>

        {/* Honest Mock Backend Status Banner */}
        <div className="mt-3 rounded border border-[#2B2F37] bg-[#101010] p-3 text-[11px] leading-relaxed text-zinc-400">
          <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#DFFF00]">
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Mock Conversation Mode</span>
          </div>
          <p className="mt-1.5">
            Live Agnes 3.0 Flash LLM synthesis is not connected yet. Responses use deterministic mock scientific summaries ready for{" "}
            <span className="font-mono text-zinc-300">{env.apiBaseUrl}</span> integration.
          </p>
        </div>

        {/* Active Protein Context Selector */}
        <div className="mt-4 flex-1 overflow-y-auto ps-scrollbar">
          <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
            Active Protein Context
          </p>
          <ul className="mt-2 space-y-1.5">
            {DEMO_PROTEIN_CATALOG.map((item) => {
              const active = item.id === selectedTarget.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedTarget(item)}
                    className={`flex w-full items-center justify-between rounded border px-2.5 py-2 text-left transition-colors ${
                      active
                        ? "border-[#DFFF00]/55 bg-[#DFFF00]/10 text-white"
                        : "border-[#1D2025] bg-[#0D0E10] text-zinc-400 hover:border-[#2C3038] hover:text-zinc-200"
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="block truncate text-xs font-medium">
                        {item.shortName}
                      </span>
                      <span className="font-mono text-[10px] text-zinc-500">
                        PDB {item.pdbId} • {item.chains.length} chains
                      </span>
                    </div>
                    {active && (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-[#DFFF00]" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Quick Link to Active 3D Structure */}
        <div className="mt-4 border-t border-[#1C1F24] pt-3">
          <Link
            href={`/protein/${encodeURIComponent(selectedTarget.id)}`}
            className="flex items-center justify-between rounded border border-[#272A31] bg-[#101010] px-3 py-2 text-xs text-zinc-200 transition-colors hover:border-[#DFFF00]/50 hover:text-[#DFFF00]"
          >
            <span className="flex items-center gap-2 truncate">
              <Database className="h-3.5 w-3.5 shrink-0 text-[#00E5FF]" />
              <span className="truncate">Inspect {selectedTarget.pdbId} in 3D</span>
            </span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
          </Link>
        </div>
      </aside>

      {/* Main Conversation Area */}
      <section
        aria-label="Conversation History"
        className="flex min-h-0 flex-1 flex-col bg-[#050505]"
      >
        {/* Top Context Strip */}
        <div className="flex items-center justify-between border-b border-[#1A1C21] bg-[#080808] px-5 py-2.5">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
              Target Focus:
            </span>
            <span className="font-semibold text-white">{selectedTarget.name}</span>
            <span className="rounded border border-[#DFFF00]/35 bg-[#DFFF00]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#DFFF00]">
              {selectedTarget.pdbId}
            </span>
          </div>

          <span className="hidden font-mono text-[10px] text-zinc-500 sm:inline">
            UniProt {selectedTarget.uniprotId}
          </span>
        </div>

        {/* Scrollable Message Stream */}
        <div className="ps-scrollbar flex-1 space-y-5 overflow-y-auto px-4 py-6 sm:px-8">
          <div className="mx-auto max-w-4xl space-y-5">
            {messages.map((msg) => (
              <ChatMessage key={msg.id} message={msg} />
            ))}

            {isGenerating && (
              <div
                role="status"
                aria-label="Generating response"
                className="flex items-center gap-3 font-mono text-xs text-zinc-400"
              >
                <span className="flex h-2 w-2 animate-ping rounded-full bg-[#DFFF00]" />
                <span>Synthesizing structural analysis for {selectedTarget.pdbId}...</span>
              </div>
            )}

            <div ref={bottomAnchorRef} />
          </div>
        </div>

        {/* Bottom Message Input & Suggested Questions */}
        <ChatInput
          disabled={isGenerating}
          suggestedQuestions={SUGGESTED_CHAT_QUESTIONS}
          onSendMessage={handleSendMessage}
        />
      </section>
    </div>
  );
}
