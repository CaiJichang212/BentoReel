import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export interface FrameAnnotation {
  id: string;
  frame: number;
  mmss: string;
  chapterId?: string;
  activeSceneFile?: string;
  note: string;
  createdAt: string;
  updatedAt?: string;
}

export interface RecentEpisodeEntry {
  episodeDir: string;
  episodeId: string;
  title: string;
  updatedAt: string;
}

export interface ServerState {
  lastEpisodeDir?: string;
  recentEpisodes: RecentEpisodeEntry[];
  annotationsByEpisode: Record<string, FrameAnnotation[]>;
}

const DEFAULT_STATE: ServerState = {
  recentEpisodes: [],
  annotationsByEpisode: {},
};

export function resolveDataDir(argv: string[] = process.argv): string {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--data-dir=")) {
      const value = arg.slice("--data-dir=".length).trim();
      if (value) return path.resolve(value);
    } else if (arg === "--data-dir" && i + 1 < argv.length) {
      const value = argv[i + 1]?.trim();
      if (value) return path.resolve(value);
    }
  }
  const envDir = process.env.BENTOREEL_DATA_DIR?.trim();
  if (envDir) {
    return path.resolve(envDir);
  }
  return path.join(os.tmpdir(), "bentoreel-data");
}

export class StateStore {
  readonly dataDir: string;
  readonly statePath: string;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(dataDir: string = resolveDataDir()) {
    this.dataDir = path.resolve(dataDir);
    this.statePath = path.join(this.dataDir, "state.json");
  }

  async load(): Promise<ServerState> {
    try {
      const raw = await fs.readFile(this.statePath, "utf-8");
      const parsed = JSON.parse(raw) as Partial<ServerState>;
      return {
        lastEpisodeDir:
          typeof parsed.lastEpisodeDir === "string"
            ? parsed.lastEpisodeDir
            : undefined,
        recentEpisodes: Array.isArray(parsed.recentEpisodes)
          ? parsed.recentEpisodes
          : [],
        annotationsByEpisode:
          parsed.annotationsByEpisode &&
          typeof parsed.annotationsByEpisode === "object"
            ? parsed.annotationsByEpisode
            : {},
      };
    } catch {
      return {
        recentEpisodes: [],
        annotationsByEpisode: {},
      };
    }
  }

  private async save(state: ServerState): Promise<void> {
    await fs.mkdir(this.dataDir, { recursive: true });
    const tmpPath = `${this.statePath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(state, null, 2), "utf-8");
    await fs.rename(tmpPath, this.statePath);
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(fn, fn);
    this.writeQueue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  async recordEpisode(entry: {
    episodeDir: string;
    episodeId: string;
    title: string;
  }): Promise<ServerState> {
    const resolvedDir = path.resolve(entry.episodeDir);
    return this.enqueue(async () => {
      const state = await this.load();
      const now = new Date().toISOString();
      const filtered = state.recentEpisodes.filter(
        (e) => path.resolve(e.episodeDir) !== resolvedDir,
      );
      const nextRecent: RecentEpisodeEntry[] = [
        {
          episodeDir: resolvedDir,
          episodeId: entry.episodeId,
          title: entry.title,
          updatedAt: now,
        },
        ...filtered,
      ].slice(0, 30);

      const nextState: ServerState = {
        ...state,
        lastEpisodeDir: resolvedDir,
        recentEpisodes: nextRecent,
      };
      await this.save(nextState);
      return nextState;
    });
  }

  async getAnnotations(episodeDir: string): Promise<FrameAnnotation[]> {
    const resolvedDir = path.resolve(episodeDir);
    const state = await this.load();
    return state.annotationsByEpisode[resolvedDir] ?? [];
  }

  async saveAnnotations(
    episodeDir: string,
    annotations: FrameAnnotation[],
  ): Promise<FrameAnnotation[]> {
    const resolvedDir = path.resolve(episodeDir);
    return this.enqueue(async () => {
      const state = await this.load();
      const nextState: ServerState = {
        ...state,
        annotationsByEpisode: {
          ...state.annotationsByEpisode,
          [resolvedDir]: annotations,
        },
      };
      await this.save(nextState);
      return annotations;
    });
  }

  async getLastEpisodeDir(): Promise<string | undefined> {
    const state = await this.load();
    return state.lastEpisodeDir;
  }

  async listRecentEpisodes(): Promise<{
    lastEpisodeDir?: string;
    recentEpisodes: RecentEpisodeEntry[];
  }> {
    const state = await this.load();
    return {
      lastEpisodeDir: state.lastEpisodeDir,
      recentEpisodes: state.recentEpisodes ?? DEFAULT_STATE.recentEpisodes,
    };
  }
}
