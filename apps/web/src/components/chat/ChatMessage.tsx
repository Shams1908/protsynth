"use client";

import Link from "next/link";
import { ArrowUpRight, Bot, Dna, User } from "lucide-react";

import type { ChatMessageItem } from "@/types/protsynth";

interface ChatMessageProps {
  message: ChatMessageItem;
}

export function ChatMessage({ message }: ChatMessageProps) {
  const isUser = message.role === "user";

  return (
    <div
      className={`flex w-full gap-3.5 ${
        isUser ? "justify-end" : "justify-start"
      }`}
    >
      {/* Assistant Avatar */}
      {!isUser && (
        <div
          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#DFFF00]/45 bg-[#101010] text-[#DFFF00]"
          aria-hidden="true"
        >
          <Bot className="h-4 w-4" />
        </div>
      )}

      {/* Bubble Container */}
      <div
        className={`max-w-2xl rounded border px-4 py-3.5 text-xs leading-relaxed sm:text-sm ${
          isUser
            ? "border-[#DFFF00]/45 bg-[#15180E] text-zinc-100"
            : "border-[#23262C] bg-[#101010] text-zinc-200"
        }`}
      >
        {/* Role & Timestamp Header */}
        <div className="mb-1.5 flex items-center justify-between gap-4 font-mono text-[10px] text-zinc-500">
          <span className={isUser ? "text-[#DFFF00]" : "text-zinc-300"}>
            {isUser ? "RESEARCHER" : "PROTSYNTH AI ASSISTANT"}
          </span>
          <div className="flex items-center gap-2">
            {message.isMockResponse && (
              <span className="rounded border border-[#2C3038] bg-[#16181D] px-1.5 py-0.5 text-[9px] text-zinc-400">
                MOCK PREVIEW
              </span>
            )}
            <span>{message.timestamp}</span>
          </div>
        </div>

        {/* Message Body */}
        <div className="whitespace-pre-line text-zinc-200">
          {message.content}
        </div>

        {/* Embedded 3D Protein Structure Preview Card */}
        {message.structurePreview && (
          <div className="mt-3.5 rounded border border-[#2A2E36] bg-[#080808] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded border border-[#DFFF00]/40 bg-[#DFFF00]/10 text-[#DFFF00]">
                  <Dna className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-white">
                      {message.structurePreview.name}
                    </span>
                    <span className="rounded bg-[#DFFF00]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#DFFF00]">
                      PDB {message.structurePreview.pdbId}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-zinc-400">
                    {message.structurePreview.organism} • UniProt{" "}
                    {message.structurePreview.uniprotId}
                  </span>
                </div>
              </div>

              <Link
                href={`/protein/${encodeURIComponent(message.structurePreview.proteinId)}`}
                className="inline-flex items-center gap-1 rounded border border-[#DFFF00]/50 bg-[#DFFF00]/10 px-2.5 py-1 font-mono text-[11px] font-medium text-[#DFFF00] transition-colors hover:bg-[#DFFF00] hover:text-[#050505]"
              >
                <span>Open 3D Structure</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-2.5 grid gap-1.5 border-t border-[#1A1C21] pt-2 font-mono text-[10px] text-zinc-400 sm:grid-cols-2">
              <div>
                <span className="text-zinc-500">Focus: </span>
                <span className="text-[#00E5FF]">
                  {message.structurePreview.highlightRegion}
                </span>
              </div>
              <div>
                <span className="text-zinc-500">Assembly: </span>
                <span className="text-zinc-300">
                  {message.structurePreview.chainsLabel}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Provenance Citations */}
        {message.citations && message.citations.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#1D2026] pt-2">
            <span className="font-mono text-[10px] text-zinc-500">References:</span>
            {message.citations.map((cit) => (
              <span
                key={`${cit.source}-${cit.identifier}`}
                className="rounded border border-[#252830] bg-[#0B0B0B] px-2 py-0.5 font-mono text-[10px] text-zinc-300"
              >
                {cit.source}: {cit.identifier}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* User Avatar */}
      {isUser && (
        <div
          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#2C3038] bg-[#14161A] text-zinc-300"
          aria-hidden="true"
        >
          <User className="h-4 w-4" />
        </div>
      )}
    </div>
  );
}
