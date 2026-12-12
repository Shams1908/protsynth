"use client";

import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

interface ViewerControlsProps {
  isFullscreen: boolean;
  isAutoRotating: boolean;
  onToggleFullscreen: () => void;
  onResetCamera: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleAutoRotate: () => void;
}

export function ViewerControls({
  isFullscreen,
  isAutoRotating,
  onToggleFullscreen,
  onResetCamera,
  onZoomIn,
  onZoomOut,
  onToggleAutoRotate,
}: ViewerControlsProps) {
  return (
    <div
      className="pointer-events-auto flex items-center gap-1 rounded border border-[#272A30] bg-[#0B0B0B]/90 p-1 backdrop-blur-md"
      role="toolbar"
      aria-label="3D Molecular Viewer Controls"
    >
      <button
        type="button"
        onClick={onToggleAutoRotate}
        title={isAutoRotating ? "Pause automatic rotation" : "Resume automatic rotation"}
        aria-label={isAutoRotating ? "Pause automatic rotation" : "Resume automatic rotation"}
        className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
          isAutoRotating
            ? "bg-[#DFFF00]/15 text-[#DFFF00]"
            : "text-zinc-400 hover:bg-[#1A1C20] hover:text-white"
        }`}
      >
        {isAutoRotating ? (
          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </button>

      <div className="h-4 w-px bg-[#26292E]" aria-hidden="true" />

      <button
        type="button"
        onClick={onZoomIn}
        title="Zoom in"
        aria-label="Zoom in"
        className="flex h-7 w-7 items-center justify-center rounded text-zinc-300 transition-colors hover:bg-[#1A1C20] hover:text-[#DFFF00]"
      >
        <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={onZoomOut}
        title="Zoom out"
        aria-label="Zoom out"
        className="flex h-7 w-7 items-center justify-center rounded text-zinc-300 transition-colors hover:bg-[#1A1C20] hover:text-[#DFFF00]"
      >
        <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={onResetCamera}
        title="Reset camera view"
        aria-label="Reset camera view"
        className="flex h-7 w-7 items-center justify-center rounded text-zinc-300 transition-colors hover:bg-[#1A1C20] hover:text-[#DFFF00]"
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={onToggleFullscreen}
        title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
        aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
        className="flex h-7 w-7 items-center justify-center rounded text-zinc-300 transition-colors hover:bg-[#1A1C20] hover:text-[#DFFF00]"
      >
        {isFullscreen ? (
          <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
