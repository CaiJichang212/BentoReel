import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterEach, describe, expect, it } from "vitest";
import { createTempDir } from "./helpers.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MCP_SERVER_ROOT = path.resolve(__dirname, "..");
const DIST_INDEX_JS = path.join(MCP_SERVER_ROOT, "dist", "index.js");

const tempDirs: string[] = [];
const activeClients: Array<{
  client: Client;
  transport: StdioClientTransport;
}> = [];

async function connectStdioClient(dataDir: string) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [DIST_INDEX_JS, `--data-dir=${dataDir}`],
    cwd: MCP_SERVER_ROOT,
    stderr: "pipe",
  });
  const client = new Client(
    { name: "bentoreel-test-client", version: "1.0.0" },
    { capabilities: {} },
  );
  await client.connect(transport);
  const handle = { client, transport };
  activeClients.push(handle);
  return handle;
}

async function closeStdioClient(handle: {
  client: Client;
  transport: StdioClientTransport;
}) {
  const idx = activeClients.indexOf(handle);
  if (idx >= 0) activeClients.splice(idx, 1);
  await handle.client.close().catch(() => undefined);
  await handle.transport.close().catch(() => undefined);
}

function parseToolJson<T = Record<string, unknown>>(res: {
  content: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, unknown>;
}): T {
  if (res.structuredContent) {
    return res.structuredContent as T;
  }
  const textPart = res.content.find((c) => c.type === "text");
  if (!textPart?.text) {
    throw new Error("Tool returned no structuredContent or text content");
  }
  return JSON.parse(textPart.text) as T;
}

afterEach(async () => {
  while (activeClients.length > 0) {
    const handle = activeClients.pop()!;
    await handle.client.close().catch(() => undefined);
    await handle.transport.close().catch(() => undefined);
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
});

describe("MCP Stdio Server, Loopback Bundle & Player App", () => {
  it("exposes all 9 tools with expected _meta.ui visibility/entrypoints and serves single-file player.html with loopback CSP", async () => {
    const dataDir = await createTempDir("mcp-meta-data");
    tempDirs.push(dataDir);

    const handle = await connectStdioClient(dataDir);
    const { tools } = await handle.client.listTools();

    const expectedNames = [
      "bentoreel_init_episode",
      "bentoreel_check_script",
      "bentoreel_synthesize_audio",
      "bentoreel_inspect_frames",
      "bentoreel_open_player",
      "bentoreel_render_episode",
      "bentoreel_app_get_bundle",
      "bentoreel_app_list_episodes",
      "bentoreel_app_save_annotations",
    ];
    const byName = new Map(tools.map((t) => [t.name, t]));
    expect(tools).toHaveLength(9);
    for (const name of expectedNames) {
      expect(byName.has(name)).toBe(true);
    }

    const openPlayerMeta = byName.get("bentoreel_open_player")?._meta as {
      ui?: { resourceUri?: string; visibility?: string[] };
      "com.google.antigravity/ui"?: {
        entrypoints?: Array<{
          type: string;
          title?: string;
          hideFloatingComposer?: boolean;
        }>;
      };
    };
    expect(openPlayerMeta?.ui?.resourceUri).toBe("ui://bentoreel/player.html");
    expect(openPlayerMeta?.ui?.visibility).toEqual(["model", "app"]);

    const entrypoints =
      openPlayerMeta?.["com.google.antigravity/ui"]?.entrypoints ?? [];
    expect(
      entrypoints.some(
        (e) => e.type === "aux_pane" && e.hideFloatingComposer === true,
      ),
    ).toBe(true);
    expect(entrypoints.some((e) => e.type === "global")).toBe(true);

    for (const appOnlyName of [
      "bentoreel_app_get_bundle",
      "bentoreel_app_list_episodes",
      "bentoreel_app_save_annotations",
    ]) {
      const meta = byName.get(appOnlyName)?._meta as {
        ui?: { visibility?: string[] };
      };
      expect(meta?.ui?.visibility).toEqual(["app"]);
    }

    const resourceRes = await handle.client.readResource({
      uri: "ui://bentoreel/player.html",
    });
    expect(resourceRes.contents).toHaveLength(1);
    const content = resourceRes.contents[0] as {
      uri: string;
      mimeType?: string;
      text?: string;
      _meta?: {
        ui?: {
          csp?: {
            resourceDomains?: string[];
            connectDomains?: string[];
          };
        };
      };
    };

    expect(content.uri).toBe("ui://bentoreel/player.html");
    expect(content.mimeType).toBe("text/html;profile=mcp-app");
    expect(typeof content.text).toBe("string");
    const html = content.text ?? "";
    expect(html).not.toContain("BentoReel Player UI not built");
    expect(html.toLowerCase()).toContain("<!doctype html>");
    const htmlBytes = Buffer.byteLength(html, "utf-8");
    expect(htmlBytes).toBeGreaterThan(10_000);
    expect(htmlBytes).toBeLessThan(10 * 1024 * 1024);

    // Single-file invariant: zero external <script src=...> or <link href=...> tags
    expect(/<script\b[^>]*\bsrc\s*=/i.test(html)).toBe(false);
    expect(/<link\b[^>]*\bhref\s*=/i.test(html)).toBe(false);

    const resourceDomains = content._meta?.ui?.csp?.resourceDomains ?? [];
    const connectDomains = content._meta?.ui?.csp?.connectDomains ?? [];
    expect(resourceDomains).toHaveLength(1);
    expect(connectDomains).toHaveLength(1);
    expect(resourceDomains[0]).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(connectDomains[0]).toBe(resourceDomains[0]);
  });

  it("supports init -> open_player({}) -> get_bundle loopback ESM fetch -> list_episodes -> save_annotations persisted across restart", async () => {
    const dataDir = await createTempDir("mcp-persist-data");
    const workspaceDir = await createTempDir("mcp-workspace");
    tempDirs.push(dataDir, workspaceDir);

    const handle1 = await connectStdioClient(dataDir);

    // 1. Fresh open_player({}) returns emptyState: true and < 1 MiB payload
    const emptyRes = await handle1.client.callTool({
      name: "bentoreel_open_player",
      arguments: {},
    });
    const emptyBytes = Buffer.byteLength(JSON.stringify(emptyRes), "utf-8");
    expect(emptyBytes).toBeLessThan(1024 * 1024);
    const emptyJson = parseToolJson<{
      emptyState: boolean;
      episodeDir: string | null;
      recentEpisodes: unknown[];
    }>(emptyRes as never);
    expect(emptyJson.emptyState).toBe(true);
    expect(emptyJson.episodeDir).toBeNull();
    expect(emptyJson.recentEpisodes).toEqual([]);

    // 2. Init episode
    const initRes = await handle1.client.callTool({
      name: "bentoreel_init_episode",
      arguments: {
        workspaceDir,
        slug: "mcp-player-smoke",
        title: "MCP 播放器集成测试",
        date: "2026-12-21",
        arc: "A",
        fps: 30,
      },
    });
    const initJson = parseToolJson<{
      episodeDir: string;
      episodeId: string;
      filesCreated: string[];
    }>(initRes as never);
    expect(initJson.episodeId).toBe("2026-12-21-mcp-player-smoke");
    expect(initJson.filesCreated).toContain("storyboard.json");
    expect(initJson.filesCreated).toContain("scenes/index.ts");

    // 3. open_player({}) resolves lastEpisodeDir automatically with compact payload (< 1 MiB)
    const openRes = await handle1.client.callTool({
      name: "bentoreel_open_player",
      arguments: {},
    });
    const openBytes = Buffer.byteLength(JSON.stringify(openRes), "utf-8");
    expect(openBytes).toBeLessThan(1024 * 1024);
    const openJson = parseToolJson<{
      emptyState: boolean;
      episodeDir: string;
      episodeId: string;
      title: string;
      fps: number;
      bundleRevision: string;
      recentEpisodes: Array<{ episodeDir: string; episodeId: string }>;
    }>(openRes as never);
    expect(openJson.emptyState).toBe(false);
    expect(openJson.episodeDir).toBe(initJson.episodeDir);
    expect(openJson.episodeId).toBe(initJson.episodeId);
    expect(openJson.fps).toBe(30);
    expect(openJson.bundleRevision).toBeTruthy();
    expect(openJson.recentEpisodes.length).toBeGreaterThanOrEqual(1);

    // 4. Read CSP origin from resource and verify bentoreel_app_get_bundle loopback ESM URL
    const resourceRes = await handle1.client.readResource({
      uri: "ui://bentoreel/player.html",
    });
    const cspOrigin = (
      resourceRes.contents[0] as {
        _meta?: { ui?: { csp?: { resourceDomains?: string[] } } };
      }
    )._meta?.ui?.csp?.resourceDomains?.[0];

    const bundleRes = await handle1.client.callTool({
      name: "bentoreel_app_get_bundle",
      arguments: { episodeDir: initJson.episodeDir },
    });
    const bundleJson = parseToolJson<{
      episodeDir: string;
      episodeId: string;
      bundleUrl: string;
      assetBaseUrl: string;
      storyboard: { episodeId: string };
      timeline: { totalFrames: number };
      annotations: unknown[];
    }>(bundleRes as never);

    expect(bundleJson.episodeId).toBe(initJson.episodeId);
    expect(bundleJson.bundleUrl.startsWith(cspOrigin!)).toBe(true);
    expect(bundleJson.assetBaseUrl.startsWith(cspOrigin!)).toBe(true);

    const httpResp = await fetch(bundleJson.bundleUrl);
    expect(httpResp.status).toBe(200);
    expect(httpResp.headers.get("content-type")).toContain("javascript");
    const bundleJs = await httpResp.text();
    expect(bundleJs).toContain("Ch01SurfaceMyth");
    expect(bundleJs).toContain("export");
    expect(bundleJs).toContain("__BENTOREEL_DEPS__");

    // 5. List episodes
    const listRes = await handle1.client.callTool({
      name: "bentoreel_app_list_episodes",
      arguments: { workspaceDir },
    });
    const listJson = parseToolJson<{
      lastEpisodeDir: string | null;
      recentEpisodes: Array<{ episodeDir: string; episodeId: string }>;
    }>(listRes as never);
    expect(listJson.lastEpisodeDir).toBe(initJson.episodeDir);
    expect(
      listJson.recentEpisodes.some(
        (e) => e.episodeId === "2026-12-21-mcp-player-smoke",
      ),
    ).toBe(true);

    // 6. Save annotations
    const annotations = [
      {
        id: "note-1",
        frame: 18,
        mmss: "00:00",
        chapterId: "ch01-surface-myth",
        activeSceneFile: "scenes/ch01-surface-myth.tsx",
        note: "Increase hero title contrast slightly",
        createdAt: "2026-12-21T18:00:00.000Z",
      },
      {
        id: "note-2",
        frame: 45,
        mmss: "00:01",
        chapterId: "ch01-surface-myth",
        activeSceneFile: "scenes/ch01-surface-myth.tsx",
        note: "Align zoom keyframe with anchor",
        createdAt: "2026-12-21T18:01:00.000Z",
      },
    ];
    const saveRes = await handle1.client.callTool({
      name: "bentoreel_app_save_annotations",
      arguments: {
        episodeDir: initJson.episodeDir,
        annotations,
      },
    });
    const saveJson = parseToolJson<{ ok: boolean; count: number }>(
      saveRes as never,
    );
    expect(saveJson).toEqual({ ok: true, count: 2 });

    // 7. Restart server with the same --data-dir and verify persistence
    await closeStdioClient(handle1);
    const handle2 = await connectStdioClient(dataDir);

    const reopenRes = await handle2.client.callTool({
      name: "bentoreel_open_player",
      arguments: {},
    });
    const reopenJson = parseToolJson<{
      emptyState: boolean;
      episodeDir: string;
      episodeId: string;
      annotations: typeof annotations;
    }>(reopenRes as never);
    expect(reopenJson.emptyState).toBe(false);
    expect(reopenJson.episodeDir).toBe(initJson.episodeDir);
    expect(reopenJson.episodeId).toBe(initJson.episodeId);
    expect(reopenJson.annotations).toEqual(annotations);

    const listAfterRestart = parseToolJson<{
      lastEpisodeDir: string | null;
      recentEpisodes: Array<{ episodeId: string }>;
    }>(
      (await handle2.client.callTool({
        name: "bentoreel_app_list_episodes",
        arguments: {},
      })) as never,
    );
    expect(listAfterRestart.lastEpisodeDir).toBe(initJson.episodeDir);
    expect(
      listAfterRestart.recentEpisodes.some(
        (e) => e.episodeId === "2026-12-21-mcp-player-smoke",
      ),
    ).toBe(true);
  });

  it("boots and completes initialize handshake when launched through a symlinked plugin root and exits cleanly on stdin EOF", async () => {
    const dataDir = await createTempDir("mcp-symlink-data");
    const symlinkHolder = await createTempDir("mcp-symlink-plugin");
    tempDirs.push(dataDir, symlinkHolder);

    const pluginRootTarget = path.resolve(MCP_SERVER_ROOT, "..");
    const symlinkPluginRoot = path.join(symlinkHolder, "bentoreel");
    await fs.symlink(pluginRootTarget, symlinkPluginRoot, "dir");

    const symlinkEntry = path.join(
      symlinkPluginRoot,
      "mcp-server",
      "dist",
      "index.js",
    );

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [symlinkEntry, `--data-dir=${dataDir}`],
      cwd: symlinkHolder,
      stderr: "pipe",
    });
    const client = new Client(
      { name: "bentoreel-symlink-test-client", version: "1.0.0" },
      { capabilities: {} },
    );
    await client.connect(transport);
    const handle = { client, transport };
    activeClients.push(handle);

    const { tools } = await client.listTools();
    expect(tools).toHaveLength(9);
    await closeStdioClient(handle);

    const oneShotResult = await new Promise<{
      code: number | null;
      stdout: string;
      stderr: string;
    }>((resolvePromise, rejectPromise) => {
      const child = spawn(
        process.execPath,
        [symlinkEntry, `--data-dir=${dataDir}`],
        {
          cwd: symlinkHolder,
          stdio: ["pipe", "pipe", "pipe"],
        },
      );
      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        rejectPromise(
          new Error(
            `Symlinked MCP server did not exit on stdin EOF within 5s. stdout=${stdout} stderr=${stderr}`,
          ),
        );
      }, 5000);

      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString("utf-8");
      });
      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString("utf-8");
      });
      child.on("error", (err) => {
        clearTimeout(timer);
        rejectPromise(err);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        resolvePromise({ code, stdout, stderr });
      });

      child.stdin.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2024-11-05",
            capabilities: {},
            clientInfo: { name: "symlink-eof-test", version: "1.0.0" },
          },
        }) + "\n",
      );
      child.stdin.end();
    });

    expect(oneShotResult.code).toBe(0);
    const lines = oneShotResult.stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    expect(lines.length).toBeGreaterThanOrEqual(1);
    const parsed = JSON.parse(lines[0]) as {
      result?: {
        protocolVersion?: string;
        serverInfo?: { name?: string; version?: string };
      };
    };
    expect(parsed.result?.protocolVersion).toBe("2024-11-05");
    expect(parsed.result?.serverInfo?.name).toBe("bentoreel");
  });
});
