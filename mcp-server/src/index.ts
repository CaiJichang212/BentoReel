#!/usr/bin/env node
import { realpathSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
} from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { LoopbackBundleServer } from "./http/server.js";
import { resolveDataDir, StateStore } from "./state.js";
import { registerAllTools } from "./tools/index.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PLAYER_RESOURCE_URI = "ui://bentoreel/player.html";

async function resolvePlayerHtmlPath(): Promise<string> {
  const envPath = process.env.BENTOREEL_PLAYER_HTML?.trim();
  if (envPath) {
    return path.resolve(envPath);
  }
  const candidates = [
    path.resolve(__dirname, "ui", "player.html"),
    path.resolve(__dirname, "..", "dist", "ui", "player.html"),
  ];
  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // try next
    }
  }
  return candidates[0];
}

export interface BentoReelServerHandle {
  server: McpServer;
  stateStore: StateStore;
  bundleServer: LoopbackBundleServer;
  origin: string;
  close: () => Promise<void>;
}

export async function createBentoReelServer(options?: {
  dataDir?: string;
}): Promise<BentoReelServerHandle> {
  const dataDir = options?.dataDir ?? resolveDataDir(process.argv);
  const stateStore = new StateStore(dataDir);
  const bundleServer = new LoopbackBundleServer();
  const origin = await bundleServer.start();

  const server = new McpServer(
    {
      name: "bentoreel",
      version: "3.0.0",
    },
    {
      capabilities: {
        tools: {},
        resources: {},
      },
    },
  );

  const uiMeta = {
    prefersBorder: false,
    csp: {
      resourceDomains: [origin],
      connectDomains: [origin],
    },
  };

  registerAppResource(
    server,
    "BentoReel Player",
    PLAYER_RESOURCE_URI,
    {
      description:
        "Interactive Remotion Sidebar Player MCP App with frame scrubbing, chapter jump rail, cover safe-area toggle, and accumulated director annotations.",
      mimeType: RESOURCE_MIME_TYPE,
      _meta: {
        ui: uiMeta,
      },
    },
    async () => {
      const htmlPath = await resolvePlayerHtmlPath();
      let htmlText: string;
      try {
        htmlText = await fs.readFile(htmlPath, "utf-8");
      } catch (err) {
        htmlText = `<!doctype html><html><body><h1>BentoReel Player UI not built</h1><p>Expected ${htmlPath}: ${(err as Error).message}</p></body></html>`;
      }

      return {
        contents: [
          {
            uri: PLAYER_RESOURCE_URI,
            mimeType: RESOURCE_MIME_TYPE,
            text: htmlText,
            _meta: {
              ui: uiMeta,
            },
          },
        ],
      };
    },
  );

  registerAllTools(server, {
    stateStore,
    bundleServer,
  });

  const close = async () => {
    await server.close().catch(() => undefined);
    await bundleServer.close().catch(() => undefined);
  };

  return {
    server,
    stateStore,
    bundleServer,
    origin,
    close,
  };
}

export function isDirectExecution(
  metaUrl: string,
  argv1: string | undefined = process.argv[1],
): boolean {
  if (!argv1) return false;
  const modulePath = fileURLToPath(metaUrl);
  if (path.resolve(argv1) === path.resolve(modulePath)) {
    return true;
  }
  try {
    return realpathSync(argv1) === realpathSync(modulePath);
  } catch {
    return false;
  }
}

export async function startStdioServer(): Promise<void> {
  const writeStderr = (...args: unknown[]) => {
    console.error(...args);
  };
  console.log = writeStderr;
  console.info = writeStderr;
  console.debug = writeStderr;
  console.warn = writeStderr;

  const handle = await createBentoReelServer();
  const transport = new StdioServerTransport();

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    await handle.close();
    process.exit(0);
  };

  process.once("SIGINT", () => {
    void shutdown();
  });
  process.once("SIGTERM", () => {
    void shutdown();
  });

  await handle.server.connect(transport);
  handle.bundleServer.unref();
}

if (isDirectExecution(import.meta.url)) {
  startStdioServer().catch((err) => {
    console.error("[bentoreel-mcp] Fatal startup error:", err);
    process.exit(1);
  });
}
