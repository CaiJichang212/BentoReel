import React, { useState } from "react";
import type { FrameAnnotation } from "../types";

export interface DirectorNotesPanelProps {
  nativeFrame: number;
  mmss: string;
  chapterId?: string;
  chapterTitle?: string;
  activeSceneFile?: string;
  annotations: FrameAnnotation[];
  saveStatus: "idle" | "saving" | "saved" | "error";
  saveError?: string | null;
  canAttachContext: boolean;
  canSendMessage: boolean;
  actionFeedback?: string | null;
  onPauseForNote: () => void;
  onAddAnnotation: (note: string) => void;
  onUpdateAnnotation: (id: string, note: string) => void;
  onDeleteAnnotation: (id: string) => void;
  onSeekToFrame: (nativeFrame: number) => void;
  onAttachContext: () => void;
  onSendRevision: () => void;
}

export const DirectorNotesPanel: React.FC<DirectorNotesPanelProps> = ({
  nativeFrame,
  mmss,
  chapterId,
  chapterTitle,
  activeSceneFile,
  annotations,
  saveStatus,
  saveError,
  canAttachContext,
  canSendMessage,
  actionFeedback,
  onPauseForNote,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onSeekToFrame,
  onAttachContext,
  onSendRevision,
}) => {
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onPauseForNote();
    onAddAnnotation(trimmed);
    setDraft("");
  };

  const handleStartEdit = (ann: FrameAnnotation) => {
    setEditingId(ann.id);
    setEditingText(ann.note);
  };

  const handleCommitEdit = (id: string) => {
    const trimmed = editingText.trim();
    if (trimmed) {
      onUpdateAnnotation(id, trimmed);
    }
    setEditingId(null);
    setEditingText("");
  };

  return (
    <section className="br-notes-panel" aria-label="Frame Director Annotations">
      <div className="br-notes-header">
        <div className="br-notes-title-row">
          <span className="br-notes-heading">Director Notes</span>
          <span className="br-notes-count">{annotations.length}</span>
          <span className="br-save-pill" data-status={saveStatus}>
            {saveStatus === "saving"
              ? "Saving…"
              : saveStatus === "saved"
                ? "Saved"
                : saveStatus === "error"
                  ? `Save failed${saveError ? `: ${saveError}` : ""}`
                  : "Ready"}
          </span>
        </div>

        <div className="br-cursor-context">
          <span className="br-mono-chip">F {nativeFrame}</span>
          <span className="br-mono-chip">{mmss}</span>
          {chapterTitle && (
            <span className="br-context-chip" title={chapterId}>
              {chapterTitle}
            </span>
          )}
          {activeSceneFile && (
            <span className="br-mono-chip br-scene-chip">{activeSceneFile}</span>
          )}
        </div>
      </div>

      <form className="br-note-form" onSubmit={handleSubmit}>
        <textarea
          className="br-note-input"
          rows={2}
          value={draft}
          onFocus={onPauseForNote}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              handleSubmit(e);
            }
          }}
          placeholder={`Add director note at ${mmss} (frame ${nativeFrame})…`}
        />
        <button
          type="submit"
          className="br-btn br-btn-primary"
          disabled={!draft.trim()}
        >
          Add Note @ F{nativeFrame}
        </button>
      </form>

      <div className="br-notes-list">
        {annotations.length === 0 ? (
          <div className="br-notes-empty">
            Pause on any frame to log layout, timing, or visual polish notes. Notes persist automatically across reloads.
          </div>
        ) : (
          annotations.map((ann) => {
            const isEditing = editingId === ann.id;
            return (
              <div key={ann.id} className="br-note-card">
                <div className="br-note-card-top">
                  <button
                    type="button"
                    className="br-note-jump"
                    onClick={() => onSeekToFrame(ann.frame)}
                    title={`Jump to frame ${ann.frame} (${ann.mmss})`}
                  >
                    <span>{ann.mmss}</span>
                    <span>·</span>
                    <span>F{ann.frame}</span>
                    {ann.activeSceneFile && (
                      <span className="br-note-scene">{ann.activeSceneFile}</span>
                    )}
                  </button>
                  <div className="br-note-card-actions">
                    {!isEditing && (
                      <button
                        type="button"
                        className="br-btn-ghost"
                        onClick={() => handleStartEdit(ann)}
                      >
                        Edit
                      </button>
                    )}
                    <button
                      type="button"
                      className="br-btn-ghost br-btn-danger"
                      onClick={() => onDeleteAnnotation(ann.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {isEditing ? (
                  <div className="br-note-edit-box">
                    <textarea
                      className="br-note-input"
                      rows={2}
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                    />
                    <div className="br-note-edit-actions">
                      <button
                        type="button"
                        className="br-btn br-btn-primary"
                        onClick={() => handleCommitEdit(ann.id)}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="br-btn"
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="br-note-body">{ann.note}</div>
                )}
              </div>
            );
          })
        )}
      </div>

      {(canAttachContext || canSendMessage) && (
        <div className="br-notes-footer">
          {canAttachContext && (
            <button
              type="button"
              className="br-btn"
              onClick={onAttachContext}
              disabled={annotations.length === 0}
              title="Attach all accumulated episode notes to the next conversation message"
            >
              Attach Context ({annotations.length})
            </button>
          )}
          {canSendMessage && (
            <button
              type="button"
              className="br-btn br-btn-accent"
              onClick={onSendRevision}
              title="Send formatted revision request with accumulated notes to the conversation"
            >
              Send Revision
            </button>
          )}
          {actionFeedback && (
            <span className="br-action-feedback">{actionFeedback}</span>
          )}
        </div>
      )}
    </section>
  );
};
