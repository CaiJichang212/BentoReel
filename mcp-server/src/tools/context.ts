import type { LoopbackBundleServer } from "../http/server.js";
import type { StateStore } from "../state.js";

export interface ToolContext {
  stateStore: StateStore;
  bundleServer: LoopbackBundleServer;
}

export function jsonToolResult<T extends Record<string, unknown>>(
  data: T,
  isError = false,
) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
    structuredContent: data,
    ...(isError ? { isError: true } : {}),
  };
}
