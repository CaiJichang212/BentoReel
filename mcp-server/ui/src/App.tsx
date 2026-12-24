import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  App as McpApp,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
  type McpUiHostCapabilities,
  type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps";
import type { PlayerRef } from "@remotion/player";
import type { SceneProps } from "@bentoreel/engine";
import { registerSharedDeps } from "./sharedDeps";
import { VideoStage } from "./components/VideoStage";
import { CoverStage } from "./components/CoverStage";
import { DirectorNotesPanel } from "./components/DirectorNotesPanel";
import type {
  FrameAnnotation,
  GetBundleToolResult,
  ListEpisodesToolResult,
  LoadedEpisodeState,
  OpenPlayerToolResult,
  RecentEpisodeEntry,
  ViewTab,
} from "./types";
import {
  createMockEpisodeState,
  findActiveChapter,
  formatAnnotationsContextText,
  formatMmssFromFrame,
  formatRevisionPromptText,
  resolveActiveSceneFile,
  resolveEffectiveCoverProps,
  scaleTimelineForPreviewFps,
} from "./utils";

function extractToolPayload<T>(result: {
  structuredContent?: unknown;
  content?: Array<{ type: string; text?: string }>;
}): T | null {
  if (result.structuredContent && typeof result.structuredContent === "object") {
    return result.structuredContent as T;
  }
  const firstText = result.content?.find((c) => c.type === "text" && c.text)?.text;
  if (firstText) {
    try {
      return JSON.parse(firstText) as T;
    } catch {
      return null;
    }
  }
  return null;
}

function generateAnnotationId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `ann-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const App: React.FC = () => {
  const appRef = useRef<McpApp | null>(null);
  const playerRef = useRef<PlayerRef | null>(null);

  const [connected, setConnected] = useState(false);
  const [standaloneMode, setStandaloneMode] = useState(false);
  const [hostCapabilities, setHostCapabilities] = useState<McpUiHostCapabilities | undefined>(
    undefined,
  );
  const [loadingMessage, setLoadingMessage] = useState<string | null>(
    "Connecting to BentoReel MCP host…",
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [recentEpisodes, setRecentEpisodes] = useState<RecentEpisodeEntry[]>([]);
  const [loadedEpisode, setLoadedEpisode] = useState<LoadedEpisodeState | null>(null);

  const [activeTab, setActiveTab] = useState<ViewTab>("video");
  const [showSafeArea, setShowSafeArea] = useState(false);
  const [previewFps, setPreviewFps] = useState<30 | 60>(60);
  const [currentPlayerFrame, setCurrentPlayerFrame] = useState(0);
  const [pendingInitialPlayerFrame, setPendingInitialPlayerFrame] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const [annotations, setAnnotations] = useState<FrameAnnotation[]>([]);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const refreshEpisodeList = useCallback(async () => {
    const app = appRef.current;
    if (!app) return;
    try {
      const res = await app.callServerTool({
        name: "bentoreel_app_list_episodes",
        arguments: {},
      });
      if (res.isError) return;
      const listData = extractToolPayload<ListEpisodesToolResult>(
        res as { structuredContent?: unknown; content?: Array<{ type: string; text?: string }> },
      );
      if (listData?.recentEpisodes) {
        setRecentEpisodes(listData.recentEpisodes);
      }
    } catch {
      // Non-fatal in standalone/offline mode
    }
  }, []);

  const loadEpisodeBundle = useCallback(
    async (
      episodeDir: string,
      options?: { initialFrame?: number; initialTab?: ViewTab },
    ) => {
      const app = appRef.current;
      if (!app) return;

      setLoadingMessage(`Loading episode bundle…`);
      setErrorMessage(null);
      setIsPlaying(false);

      try {
        const res = await app.callServerTool({
          name: "bentoreel_app_get_bundle",
          arguments: { episodeDir },
        });
        if (res.isError) {
          const msg =
            res.content?.find((c) => c.type === "text")?.text ??
            "Failed to fetch episode bundle.";
          throw new Error(msg);
        }

        const bundle = extractToolPayload<GetBundleToolResult>(
          res as { structuredContent?: unknown; content?: Array<{ type: string; text?: string }> },
        );
        if (!bundle || !bundle.bundleUrl) {
          throw new Error("Server returned invalid bundle payload (missing bundleUrl).");
        }

        registerSharedDeps();
        const mod = (await import(/* @vite-ignore */ bundle.bundleUrl)) as {
          scenes?: Record<string, React.ComponentType<SceneProps>>;
          default?: Record<string, React.ComponentType<SceneProps>>;
        };
        const scenes =
          (mod.scenes && typeof mod.scenes === "object" ? mod.scenes : null) ??
          (mod.default && typeof mod.default === "object" ? mod.default : null) ??
          {};

        const nativeFps = bundle.timeline.fps === 30 ? 30 : 60;
        const clampedInitial = Math.max(
          0,
          Math.min(
            Math.max(0, bundle.timeline.totalFrames - 1),
            options?.initialFrame ?? 0,
          ),
        );

        setLoadedEpisode({
          episodeDir: bundle.episodeDir,
          episodeId: bundle.episodeId,
          bundleRevision: bundle.bundleRevision,
          bundleUrl: bundle.bundleUrl,
          assetBaseUrl: bundle.assetBaseUrl,
          storyboard: bundle.storyboard,
          timeline: bundle.timeline,
          coverConfig: bundle.coverConfig ?? null,
          episodeConfig: bundle.episodeConfig ?? null,
          scenes,
        });
        setPreviewFps(nativeFps);
        setCurrentPlayerFrame(clampedInitial);
        setPendingInitialPlayerFrame(clampedInitial);
        setAnnotations(
          [...(bundle.annotations ?? [])].sort((a, b) => a.frame - b.frame),
        );
        setSaveStatus("idle");
        setSaveError(null);
        if (options?.initialTab) {
          setActiveTab(options.initialTab);
        }
        setLoadingMessage(null);

        void refreshEpisodeList();
      } catch (err) {
        setLoadingMessage(null);
        setErrorMessage((err as Error).message || "Failed to load episode bundle.");
      }
    },
    [refreshEpisodeList],
  );

  useEffect(() => {
    registerSharedDeps();

    const params = new URLSearchParams(window.location.search);
    const isMock = params.get("mock") === "1";

    if (isMock) {
      const mockEp = createMockEpisodeState();
      setStandaloneMode(true);
      setLoadingMessage(null);
      setLoadedEpisode(mockEp);
      setRecentEpisodes([
        {
          episodeDir: mockEp.episodeDir,
          episodeId: mockEp.episodeId,
          title: mockEp.storyboard.title,
          updatedAt: new Date().toISOString(),
        },
      ]);
      return;
    }

    const app = new McpApp({ name: "BentoReel Player", version: "3.0.0" }, {});
    appRef.current = app;
    let disposed = false;

    const applyHostCtx = (ctx?: Partial<McpUiHostContext>) => {
      if (!ctx) return;
      if (ctx.theme) {
        applyDocumentTheme(ctx.theme);
      }
      if (ctx.styles?.variables) {
        applyHostStyleVariables(ctx.styles.variables);
      }
      if (ctx.styles?.css?.fonts) {
        applyHostFonts(ctx.styles.css.fonts);
      }
    };

    // Register ALL handlers BEFORE app.connect() so no notification is missed.
    app.ontoolinput = (inputParams) => {
      if (disposed) return;
      const args = inputParams.arguments as
        | { episodeDir?: string; initialFrame?: number; initialTab?: ViewTab }
        | undefined;
      if (args?.initialTab) {
        setActiveTab(args.initialTab);
      }
      setLoadingMessage(
        args?.episodeDir
          ? `Preparing episode: ${args.episodeDir}…`
          : "Opening BentoReel Player…",
      );
      setErrorMessage(null);
    };

    app.ontoolresult = (result) => {
      if (disposed) return;
      if (result.isError) {
        const errText =
          result.content?.find((c) => c.type === "text")?.text ??
          "Tool returned an error.";
        setLoadingMessage(null);
        setErrorMessage(errText);
        return;
      }

      const payload = extractToolPayload<OpenPlayerToolResult>(
        result as { structuredContent?: unknown; content?: Array<{ type: string; text?: string }> },
      );

      if (!payload) {
        setLoadingMessage(null);
        void refreshEpisodeList();
        return;
      }

      if (Array.isArray(payload.recentEpisodes)) {
        setRecentEpisodes(payload.recentEpisodes);
      }
      if (payload.initialTab) {
        setActiveTab(payload.initialTab);
      }

      if (payload.emptyState || !payload.episodeDir) {
        setLoadedEpisode(null);
        setLoadingMessage(null);
        void refreshEpisodeList();
        return;
      }

      void loadEpisodeBundle(payload.episodeDir, {
        initialFrame: payload.initialFrame,
        initialTab: payload.initialTab,
      });
    };

    app.ontoolcancelled = (cancelParams) => {
      if (disposed) return;
      setLoadingMessage(null);
      if (cancelParams.reason) {
        setErrorMessage(`Cancelled: ${cancelParams.reason}`);
      }
    };

    app.onhostcontextchanged = (ctx) => {
      if (disposed) return;
      applyHostCtx(ctx);
    };

    const standaloneTimeout = window.setTimeout(() => {
      if (disposed) return;
      setStandaloneMode(true);
      setLoadingMessage((prev) =>
        prev === "Connecting to BentoReel MCP host…" ? null : prev,
      );
    }, 1500);

    void app
      .connect()
      .then(() => {
        if (disposed) return;
        window.clearTimeout(standaloneTimeout);
        setConnected(true);
        setStandaloneMode(false);
        setHostCapabilities(app.getHostCapabilities());
        applyHostCtx(app.getHostContext());
        setLoadingMessage((prev) =>
          prev === "Connecting to BentoReel MCP host…" ? null : prev,
        );
      })
      .catch((err) => {
        if (disposed) return;
        window.clearTimeout(standaloneTimeout);
        setStandaloneMode(true);
        setLoadingMessage(null);
        // Keep standalone preview non-blocking if opened outside an MCP host
        if (window.parent !== window) {
          setErrorMessage(`Host handshake failed: ${(err as Error).message}`);
        }
      });

    return () => {
      disposed = true;
      window.clearTimeout(standaloneTimeout);
    };
  }, [loadEpisodeBundle, refreshEpisodeList]);

  const nativeFps = useMemo(() => {
    const raw = loadedEpisode?.timeline.fps ?? 60;
    return raw > 0 ? raw : 60;
  }, [loadedEpisode]);

  const scaledTimeline = useMemo(() => {
    if (!loadedEpisode) return null;
    return scaleTimelineForPreviewFps(loadedEpisode.timeline, previewFps);
  }, [loadedEpisode, previewFps]);

  const currentNativeFrame = useMemo(() => {
    if (!loadedEpisode) return 0;
    if (previewFps === nativeFps) return currentPlayerFrame;
    return Math.max(
      0,
      Math.min(
        Math.max(0, loadedEpisode.timeline.totalFrames - 1),
        Math.round(currentPlayerFrame * (nativeFps / previewFps)),
      ),
    );
  }, [loadedEpisode, currentPlayerFrame, previewFps, nativeFps]);

  const currentMmss = useMemo(
    () => formatMmssFromFrame(currentNativeFrame, nativeFps),
    [currentNativeFrame, nativeFps],
  );

  const activeChapter = useMemo(
    () => findActiveChapter(loadedEpisode?.timeline, currentNativeFrame),
    [loadedEpisode, currentNativeFrame],
  );

  const activeSceneFile = useMemo(
    () => resolveActiveSceneFile(activeChapter, loadedEpisode?.storyboard),
    [activeChapter, loadedEpisode],
  );

  const effectiveCoverProps = useMemo(() => {
    if (!loadedEpisode) return null;
    return resolveEffectiveCoverProps(
      loadedEpisode.storyboard,
      loadedEpisode.coverConfig,
    );
  }, [loadedEpisode]);

  const seekToNativeFrame = useCallback(
    (targetNativeFrame: number) => {
      if (!loadedEpisode || !scaledTimeline) return;
      const clampedNative = Math.max(
        0,
        Math.min(Math.max(0, loadedEpisode.timeline.totalFrames - 1), targetNativeFrame),
      );
      const targetPlayerFrame = Math.max(
        0,
        Math.min(
          Math.max(0, scaledTimeline.totalFrames - 1),
          Math.round(clampedNative * (previewFps / nativeFps)),
        ),
      );
      setCurrentPlayerFrame(targetPlayerFrame);
      setPendingInitialPlayerFrame(targetPlayerFrame);
      playerRef.current?.seekTo(targetPlayerFrame);
    },
    [loadedEpisode, scaledTimeline, previewFps, nativeFps],
  );

  const handleToggleFps = useCallback(
    (nextFps: 30 | 60) => {
      if (nextFps === previewFps || !loadedEpisode) return;
      playerRef.current?.pause();
      setIsPlaying(false);
      const nextRatio = nextFps / nativeFps;
      const nextTotal = Math.max(1, Math.round(loadedEpisode.timeline.totalFrames * nextRatio));
      const nextPlayerFrame = Math.max(
        0,
        Math.min(nextTotal - 1, Math.round(currentNativeFrame * nextRatio)),
      );
      setPreviewFps(nextFps);
      setCurrentPlayerFrame(nextPlayerFrame);
      setPendingInitialPlayerFrame(nextPlayerFrame);
    },
    [previewFps, loadedEpisode, nativeFps, currentNativeFrame],
  );

  const handlePauseForNote = useCallback(() => {
    if (playerRef.current?.isPlaying()) {
      playerRef.current.pause();
      setIsPlaying(false);
    }
  }, []);

  const persistAnnotations = useCallback(
    async (nextAnnotations: FrameAnnotation[]) => {
      const sorted = [...nextAnnotations].sort((a, b) => a.frame - b.frame);
      setAnnotations(sorted);

      if (!loadedEpisode || !connected || !appRef.current) {
        setSaveStatus("saved");
        return;
      }

      setSaveStatus("saving");
      setSaveError(null);
      try {
        const res = await appRef.current.callServerTool({
          name: "bentoreel_app_save_annotations",
          arguments: {
            episodeDir: loadedEpisode.episodeDir,
            annotations: sorted,
          },
        });
        if (res.isError) {
          throw new Error(
            res.content?.find((c) => c.type === "text")?.text ?? "Save error",
          );
        }
        setSaveStatus("saved");
      } catch (err) {
        setSaveStatus("error");
        setSaveError((err as Error).message);
      }
    },
    [loadedEpisode, connected],
  );

  const handleAddAnnotation = useCallback(
    (note: string) => {
      const now = new Date().toISOString();
      const entry: FrameAnnotation = {
        id: generateAnnotationId(),
        frame: currentNativeFrame,
        mmss: currentMmss,
        chapterId: activeChapter?.id,
        activeSceneFile,
        note,
        createdAt: now,
      };
      void persistAnnotations([...annotations, entry]);
    },
    [annotations, currentNativeFrame, currentMmss, activeChapter, activeSceneFile, persistAnnotations],
  );

  const handleUpdateAnnotation = useCallback(
    (id: string, note: string) => {
      const now = new Date().toISOString();
      const next = annotations.map((a) =>
        a.id === id ? { ...a, note, updatedAt: now } : a,
      );
      void persistAnnotations(next);
    },
    [annotations, persistAnnotations],
  );

  const handleDeleteAnnotation = useCallback(
    (id: string) => {
      const next = annotations.filter((a) => a.id !== id);
      void persistAnnotations(next);
    },
    [annotations, persistAnnotations],
  );

  const showTransientFeedback = useCallback((msg: string) => {
    setActionFeedback(msg);
    window.setTimeout(() => {
      setActionFeedback((curr) => (curr === msg ? null : curr));
    }, 3000);
  }, []);

  const canAttachContext = Boolean(hostCapabilities?.updateModelContext);
  const canSendMessage = Boolean(hostCapabilities?.message);

  const handleAttachContext = useCallback(async () => {
    if (!appRef.current || !loadedEpisode || !canAttachContext) return;
    try {
      const text = formatAnnotationsContextText({
        episodeId: loadedEpisode.episodeId,
        episodeDir: loadedEpisode.episodeDir,
        annotations,
      });
      await appRef.current.updateModelContext({
        content: [
          {
            type: "text",
            text,
            _meta: {
              "com.google.antigravity/ui": {
                label: "BentoReel Notes",
              },
            },
          },
        ],
      });
      showTransientFeedback("Attached notes to context");
    } catch (err) {
      showTransientFeedback(`Attach failed: ${(err as Error).message}`);
    }
  }, [loadedEpisode, annotations, canAttachContext, showTransientFeedback]);

  const handleSendRevision = useCallback(async () => {
    if (!appRef.current || !loadedEpisode || !canSendMessage) return;
    try {
      const text = formatRevisionPromptText({
        episodeId: loadedEpisode.episodeId,
        episodeDir: loadedEpisode.episodeDir,
        currentFrame: currentNativeFrame,
        mmss: currentMmss,
        activeSceneFile,
        annotations,
      });
      const res = await appRef.current.sendMessage({
        role: "user",
        content: [{ type: "text", text }],
      });
      if (res.isError) {
        showTransientFeedback("Host rejected revision message");
      } else {
        showTransientFeedback("Revision sent to conversation");
      }
    } catch (err) {
      showTransientFeedback(`Send failed: ${(err as Error).message}`);
    }
  }, [
    loadedEpisode,
    canSendMessage,
    currentNativeFrame,
    currentMmss,
    activeSceneFile,
    annotations,
    showTransientFeedback,
  ]);

  const handleEpisodeSelect = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const nextDir = e.target.value;
      if (!nextDir) return;
      void loadEpisodeBundle(nextDir);
    },
    [loadEpisodeBundle],
  );

  const maxPlayerFrame = scaledTimeline ? Math.max(0, scaledTimeline.totalFrames - 1) : 0;

  return (
    <div className="br-shell">
      <header className="br-topbar">
        <div className="br-brand-group">
          <span className="br-brand-dot" />
          <span className="br-brand-title">BentoReel</span>
          {standaloneMode && (
            <span className="br-badge">Preview</span>
          )}
        </div>

        <div className="br-episode-picker">
          <select
            aria-label="Select Episode"
            className="br-select"
            value={loadedEpisode?.episodeDir ?? ""}
            onChange={handleEpisodeSelect}
            disabled={recentEpisodes.length === 0 && !loadedEpisode}
          >
            {!loadedEpisode && (
              <option value="">
                {recentEpisodes.length > 0 ? "Choose an episode…" : "No episodes yet"}
              </option>
            )}
            {recentEpisodes.map((ep) => (
              <option key={ep.episodeDir} value={ep.episodeDir}>
                {ep.episodeId} · {ep.title}
              </option>
            ))}
            {loadedEpisode &&
              !recentEpisodes.some((ep) => ep.episodeDir === loadedEpisode.episodeDir) && (
                <option value={loadedEpisode.episodeDir}>
                  {loadedEpisode.episodeId} · {loadedEpisode.storyboard.title}
                </option>
              )}
          </select>
        </div>

        <div className="br-tab-group" role="tablist" aria-label="View Mode">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "video"}
            className={activeTab === "video" ? "br-tab active" : "br-tab"}
            onClick={() => setActiveTab("video")}
          >
            Video
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "cover16x9"}
            className={activeTab === "cover16x9" ? "br-tab active" : "br-tab"}
            onClick={() => setActiveTab("cover16x9")}
          >
            Cover 16:9
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "cover4x3"}
            className={activeTab === "cover4x3" ? "br-tab active" : "br-tab"}
            onClick={() => setActiveTab("cover4x3")}
          >
            Cover 4:3
          </button>
        </div>

        <button
          type="button"
          className={showSafeArea ? "br-btn br-btn-accent" : "br-btn"}
          aria-pressed={showSafeArea}
          onClick={() => setShowSafeArea((v) => !v)}
          title="Toggle Bilibili bottom-right 22% × 28% duration badge safe area overlay"
        >
          Safe 22×28
        </button>
      </header>

      {errorMessage && (
        <div className="br-banner br-banner-error" role="alert">
          <span>{errorMessage}</span>
          <button
            type="button"
            className="br-btn-ghost"
            onClick={() => setErrorMessage(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {loadingMessage && (
        <div className="br-banner br-banner-info">
          <span>{loadingMessage}</span>
        </div>
      )}

      {!loadedEpisode ? (
        <main className="br-empty-state">
          <div className="br-empty-card">
            <h2>BentoReel Studio Player</h2>
            <p>
              {recentEpisodes.length > 0
                ? "Select an episode below to inspect frames, preview Bilibili covers, and log director annotations."
                : "No compiled episode is loaded yet. Run bentoreel_init_episode or call bentoreel_open_player with an episodeDir."}
            </p>
            {recentEpisodes.length > 0 && (
              <div className="br-empty-list">
                {recentEpisodes.map((ep) => (
                  <button
                    key={ep.episodeDir}
                    type="button"
                    className="br-empty-item"
                    onClick={() => void loadEpisodeBundle(ep.episodeDir)}
                  >
                    <span className="br-empty-item-title">{ep.title}</span>
                    <span className="br-empty-item-meta">{ep.episodeId}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </main>
      ) : (
        <main className="br-workspace">
          <section className="br-stage-area">
            {activeTab === "video" && scaledTimeline && (
              <VideoStage
                playerRef={playerRef}
                assetBaseUrl={loadedEpisode.assetBaseUrl}
                storyboard={loadedEpisode.storyboard}
                scaledTimeline={scaledTimeline}
                scenes={loadedEpisode.scenes}
                episodeConfig={loadedEpisode.episodeConfig}
                previewFps={previewFps}
                initialPlayerFrame={pendingInitialPlayerFrame}
                bundleKey={`${loadedEpisode.episodeId}-${loadedEpisode.bundleRevision}`}
                onFrameChange={setCurrentPlayerFrame}
                onPlayingChange={setIsPlaying}
              />
            )}

            {activeTab === "cover16x9" && effectiveCoverProps && (
              <CoverStage
                variant="16x9"
                assetBaseUrl={loadedEpisode.assetBaseUrl}
                coverProps={effectiveCoverProps}
                showSafeAreaOverlay={showSafeArea}
              />
            )}

            {activeTab === "cover4x3" && effectiveCoverProps && (
              <CoverStage
                variant="4x3"
                assetBaseUrl={loadedEpisode.assetBaseUrl}
                coverProps={effectiveCoverProps}
                showSafeAreaOverlay={showSafeArea}
              />
            )}
          </section>

          {activeTab === "video" && scaledTimeline && (
            <section className="br-transport-bar" aria-label="Playback Controls">
              <div className="br-transport-row">
                <div className="br-transport-buttons">
                  <button
                    type="button"
                    className="br-btn br-btn-primary"
                    onClick={() => playerRef.current?.toggle()}
                  >
                    {isPlaying ? "Pause" : "Play"}
                  </button>
                  <button
                    type="button"
                    className="br-btn"
                    onClick={() => {
                      handlePauseForNote();
                      seekToNativeFrame(currentNativeFrame - 1);
                    }}
                    title="Step backward 1 frame"
                  >
                    -1f
                  </button>
                  <button
                    type="button"
                    className="br-btn"
                    onClick={() => {
                      handlePauseForNote();
                      seekToNativeFrame(currentNativeFrame + 1);
                    }}
                    title="Step forward 1 frame"
                  >
                    +1f
                  </button>
                </div>

                <div className="br-timecode">
                  <span>{currentMmss}</span>
                  <span className="br-dim">·</span>
                  <span>
                    F {currentNativeFrame} / {Math.max(0, loadedEpisode.timeline.totalFrames - 1)}
                  </span>
                </div>

                <div className="br-fps-toggle" role="group" aria-label="Preview FPS">
                  <button
                    type="button"
                    className={previewFps === 30 ? "br-fps-btn active" : "br-fps-btn"}
                    onClick={() => handleToggleFps(30)}
                  >
                    30fps
                  </button>
                  <button
                    type="button"
                    className={previewFps === 60 ? "br-fps-btn active" : "br-fps-btn"}
                    onClick={() => handleToggleFps(60)}
                  >
                    60fps
                  </button>
                </div>
              </div>

              <input
                type="range"
                aria-label="Frame Scrubber"
                className="br-scrubber"
                min={0}
                max={maxPlayerFrame}
                value={Math.min(maxPlayerFrame, currentPlayerFrame)}
                onChange={(e) => {
                  const nextPlayerFrame = Number(e.target.value);
                  setCurrentPlayerFrame(nextPlayerFrame);
                  setPendingInitialPlayerFrame(nextPlayerFrame);
                  playerRef.current?.seekTo(nextPlayerFrame);
                }}
              />

              {loadedEpisode.timeline.chapters.length > 0 && (
                <div className="br-chapter-rail" aria-label="Chapter Jump Pills">
                  {loadedEpisode.timeline.chapters.map((ch) => {
                    const isActive = activeChapter?.id === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        className={isActive ? "br-chapter-pill active" : "br-chapter-pill"}
                        onClick={() => {
                          setActiveTab("video");
                          seekToNativeFrame(ch.startFrame);
                        }}
                        title={`${ch.mmss} ${ch.title}`}
                      >
                        <span className="br-chapter-mmss">{ch.mmss}</span>
                        <span className="br-chapter-name">{ch.title}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          <DirectorNotesPanel
            nativeFrame={currentNativeFrame}
            mmss={currentMmss}
            chapterId={activeChapter?.id}
            chapterTitle={activeChapter?.title}
            activeSceneFile={activeSceneFile}
            annotations={annotations}
            saveStatus={saveStatus}
            saveError={saveError}
            canAttachContext={canAttachContext}
            canSendMessage={canSendMessage}
            actionFeedback={actionFeedback}
            onPauseForNote={handlePauseForNote}
            onAddAnnotation={handleAddAnnotation}
            onUpdateAnnotation={handleUpdateAnnotation}
            onDeleteAnnotation={handleDeleteAnnotation}
            onSeekToFrame={(frame) => {
              setActiveTab("video");
              seekToNativeFrame(frame);
            }}
            onAttachContext={() => void handleAttachContext()}
            onSendRevision={() => void handleSendRevision()}
          />
        </main>
      )}
    </div>
  );
};
