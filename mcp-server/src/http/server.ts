import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { buildEpisodeEsmBundle } from "./bundler.js";

interface RegisteredEpisodeEntry {
  revision: string;
  episodeDir: string;
  bundleCode: string;
  updatedAt: number;
}

const MIME_BY_EXT: Record<string, string> = {
  ".mjs": "application/javascript; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".css": "text/css; charset=utf-8",
};

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_BY_EXT[ext] ?? "application/octet-stream";
}

function applyCorsAndNoStore(res: http.ServerResponse): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Range, Content-Type");
  res.setHeader("Cache-Control", "no-store");
}

export class LoopbackBundleServer {
  private server: http.Server | null = null;
  private port = 0;
  private readonly episodesByRev = new Map<string, RegisteredEpisodeEntry>();

  getOrigin(): string {
    if (!this.server || this.port <= 0) {
      throw new Error("LoopbackBundleServer has not been started yet.");
    }
    return `http://127.0.0.1:${this.port}`;
  }

  unref(): void {
    this.server?.unref();
  }

  async start(): Promise<string> {
    if (this.server && this.port > 0) {
      return this.getOrigin();
    }

    this.server = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });

    await new Promise<void>((resolve, reject) => {
      this.server!.once("error", reject);
      this.server!.listen(0, "127.0.0.1", () => {
        const addr = this.server!.address();
        if (!addr || typeof addr === "string") {
          reject(new Error("Failed to resolve loopback server port"));
          return;
        }
        this.port = addr.port;
        resolve();
      });
    });

    return this.getOrigin();
  }

  async close(): Promise<void> {
    if (!this.server) return;
    const srv = this.server;
    this.server = null;
    this.port = 0;
    await new Promise<void>((resolve) => {
      srv.close(() => resolve());
    });
  }

  async registerEpisode(episodeDir: string): Promise<{
    revision: string;
    bundleUrl: string;
    assetBaseUrl: string;
    bundleCode: string;
    warnings: string[];
  }> {
    if (!this.server || this.port <= 0) {
      await this.start();
    }
    const resolvedDir = path.resolve(episodeDir);
    const compiled = await buildEpisodeEsmBundle(resolvedDir);
    const revision = `${compiled.revision}-${Date.now().toString(36)}`;

    this.episodesByRev.set(revision, {
      revision,
      episodeDir: resolvedDir,
      bundleCode: compiled.code,
      updatedAt: Date.now(),
    });

    // Keep map bounded to latest 32 revisions
    if (this.episodesByRev.size > 32) {
      const oldest = Array.from(this.episodesByRev.entries()).sort(
        (a, b) => a[1].updatedAt - b[1].updatedAt,
      );
      for (let i = 0; i < oldest.length - 32; i++) {
        this.episodesByRev.delete(oldest[i][0]);
      }
    }

    const origin = this.getOrigin();
    return {
      revision,
      bundleUrl: `${origin}/ep/${revision}/bundle.mjs`,
      assetBaseUrl: `${origin}/ep/${revision}/assets`,
      bundleCode: compiled.code,
      warnings: compiled.warnings,
    };
  }

  private async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> {
    applyCorsAndNoStore(res);

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain" });
      res.end("Method Not Allowed");
      return;
    }

    const rawUrl = req.url ?? "/";
    const pathname = decodeURIComponent(rawUrl.split("?")[0] ?? "/");

    if (pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    const match = /^\/ep\/([^/]+)\/(.+)$/.exec(pathname);
    if (!match) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not Found");
      return;
    }

    const [, rev, subPath] = match;
    const entry = this.episodesByRev.get(rev);
    if (!entry) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Unknown bundle revision");
      return;
    }

    if (subPath === "bundle.mjs" || subPath === "entry.mjs") {
      const buf = Buffer.from(entry.bundleCode, "utf-8");
      res.writeHead(200, {
        "Content-Type": "application/javascript; charset=utf-8",
        "Content-Length": String(buf.length),
      });
      if (req.method === "HEAD") {
        res.end();
      } else {
        res.end(buf);
      }
      return;
    }

    // Serve episode files under /ep/<rev>/assets/<relPath> or /ep/<rev>/<relPath>
    const relPath = subPath.startsWith("assets/")
      ? subPath.slice("assets/".length)
      : subPath;

    const targetPath = path.resolve(entry.episodeDir, relPath);
    const rootWithSep = entry.episodeDir.endsWith(path.sep)
      ? entry.episodeDir
      : entry.episodeDir + path.sep;

    if (!targetPath.startsWith(rootWithSep)) {
      res.writeHead(403, { "Content-Type": "text/plain" });
      res.end("Forbidden");
      return;
    }

    try {
      const stat = await fs.stat(targetPath);
      if (!stat.isFile()) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not Found");
        return;
      }

      const mime = getMimeType(targetPath);
      const totalSize = stat.size;
      const rangeHeader = req.headers.range;

      if (rangeHeader && rangeHeader.startsWith("bytes=")) {
        const [startStr, endStr] = rangeHeader.replace("bytes=", "").split("-");
        const start = startStr ? Number.parseInt(startStr, 10) : 0;
        const end = endStr
          ? Math.min(totalSize - 1, Number.parseInt(endStr, 10))
          : totalSize - 1;

        if (
          Number.isNaN(start) ||
          Number.isNaN(end) ||
          start < 0 ||
          start > end ||
          start >= totalSize
        ) {
          res.writeHead(416, {
            "Content-Range": `bytes */${totalSize}`,
          });
          res.end();
          return;
        }

        const chunkLen = end - start + 1;
        res.writeHead(206, {
          "Content-Type": mime,
          "Content-Range": `bytes ${start}-${end}/${totalSize}`,
          "Accept-Ranges": "bytes",
          "Content-Length": String(chunkLen),
        });
        if (req.method === "HEAD") {
          res.end();
          return;
        }
        const fh = await fs.open(targetPath, "r");
        try {
          const buf = Buffer.allocUnsafe(chunkLen);
          await fh.read(buf, 0, chunkLen, start);
          res.end(buf);
        } finally {
          await fh.close();
        }
        return;
      }

      const data = await fs.readFile(targetPath);
      res.writeHead(200, {
        "Content-Type": mime,
        "Accept-Ranges": "bytes",
        "Content-Length": String(data.length),
      });
      if (req.method === "HEAD") {
        res.end();
      } else {
        res.end(data);
      }
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not Found");
    }
  }
}
