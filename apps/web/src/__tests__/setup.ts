import "@testing-library/jest-dom/vitest";

// Provide clean canvas stub for jsdom environment so 3D viewer tests do not log noisy NotImplemented errors
if (typeof HTMLCanvasElement !== "undefined") {
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
}
