"use client";

import { useState, type FormEvent, type KeyboardEvent } from "react";
import { SendHorizontal } from "lucide-react";

interface ChatInputProps {
  disabled?: boolean;
  suggestedQuestions: string[];
  onSendMessage: (content: string) => void;
}

export function ChatInput({
  disabled = false,
  suggestedQuestions,
  onSendMessage,
}: ChatInputProps) {
  const [draft, setDraft] = useState("");

  const submitDraft = () => {
    const trimmed = draft.trim();
    if (!trimmed || disabled) return;
    onSendMessage(trimmed);
    setDraft("");
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    submitDraft();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitDraft();
    }
  };

  return (
    <div className="border-t border-[#1F2228] bg-[#080808]/95 px-4 py-3.5 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-2.5">
        {/* Suggested Protein Questions */}
        <div
          className="flex flex-wrap items-center gap-1.5"
          aria-label="Suggested protein questions"
        >
          {suggestedQuestions.map((question) => (
            <button
              key={question}
              type="button"
              disabled={disabled}
              onClick={() => onSendMessage(question)}
              className="rounded border border-[#24272F] bg-[#101010] px-2.5 py-1 text-left text-[11px] text-zinc-300 transition-colors hover:border-[#DFFF00]/45 hover:text-[#DFFF00] disabled:opacity-50"
            >
              {question}
            </button>
          ))}
        </div>

        {/* Input Form */}
        <form onSubmit={handleSubmit} className="flex items-end gap-2.5">
          <div className="relative flex-1">
            <textarea
              rows={2}
              value={draft}
              disabled={disabled}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about protein function, secondary structure, binding sites, or compare targets..."
              aria-label="Message ProtSynth AI Assistant"
              className="w-full resize-none rounded border border-[#292C33] bg-[#101010] px-3.5 py-2.5 text-xs text-zinc-100 placeholder-zinc-500 transition-colors focus:border-[#DFFF00]/65 focus:outline-none disabled:opacity-60 sm:text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={disabled || draft.trim().length === 0}
            aria-label="Send message"
            className="inline-flex h-[58px] shrink-0 items-center justify-center gap-2 rounded border border-[#DFFF00] bg-[#DFFF00] px-4 text-xs font-semibold text-[#050505] shadow-lime-glow-sm transition-all hover:bg-[#EAFF4D] disabled:cursor-not-allowed disabled:border-[#2A2D34] disabled:bg-[#17191E] disabled:text-zinc-500 disabled:shadow-none sm:px-5"
          >
            <span>Send</span>
            <SendHorizontal className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
}
