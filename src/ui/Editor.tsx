import React, { useCallback, useEffect, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import type { Brief, Job, Project, ServerConfig } from "../../shared/types";
import { dimensions, fmtTime, totalDuration } from "../../shared/timeline";
import { Main } from "../remotion/Main";
import { api } from "./api";
import type { FxItem } from "./catalog";
import { EffectsLibrary } from "./EffectsLibrary";
import { HistoryPanel, Inspector } from "./Inspector";
import { applyFx, deleteSelected, splitAt } from "./ops";
import { type Selection, timeStore, useProject, useTime } from "./store";
import { Timeline } from "./Timeline";
import { Wizard } from "./Wizard";

type Page = "media" | "edit" | "deliver";

export function Editor({ initial, config, onExit }: { initial: Project; config: ServerConfig | null; onExit: () => void }) {
  const store = useProject(initial);
  const p = store.project;
  const [page, setPage] = useState<Page>(p.clips.length ? "edit" : "media");
  const [sel, setSel] = useState<Selection>(null);
  const [leftTab, setLeftTab] = useState<"fx" | "media">("fx");
  const [rightTab, setRightTab] = useState<"insp" | "hist">("insp");
  const [pps, setPps] = useState(40);
  const [wizard, setWizard] = useState(false);
  const [job, setJob] = useState<{ title: string; j: Job | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const playerRef = useRef<PlayerRef>(null);

  const fps = p.fps;
  const total = totalDuration(p);
  const durationInFrames = Math.max(1, Math.round(total * fps));
  const dim = dimensions(p.aspect);

  // keep playhead time in sync with the player
  useEffect(() => {
    const pl = playerRef.current;
    if (!pl) return;
    const onFrame = (e: { detail: { frame: number } }) => timeStore.set(e.detail.frame / fps);
    pl.addEventListener("frameupdate", onFrame);
    pl.addEventListener("seeked", onFrame);
    return () => {
      pl.removeEventListener("frameupdate", onFrame);
      pl.removeEventListener("seeked", onFrame);
    };
  }, [fps, page, durationInFrames]);

  const seek = useCallback(
    (t: number) => {
      const f = Math.max(0, Math.min(durationInFrames - 1, Math.round(t * fps)));
      playerRef.current?.seekTo(f);
      timeStore.set(f / fps);
    },
    [durationInFrames, fps],
  );

  const runJob = async <T,>(title: string, start: () => Promise<{ jobId: string }>): Promise<T | null> => {
    setError(null);
    setJob({ title, j: null });
    try {
      const { jobId } = await start();
      const r = await api.waitJob<T>(jobId, (j) => setJob({ title, j }));
      return r;
    } catch (e: any) {
      setError(e.message ?? String(e));
      return null;
    } finally {
      setJob(null);
    }
  };

  const startAutoEdit = async (brief: Brief) => {
    setWizard(false);
    await api.saveProject(p);
    const r = await runJob<Project>("✦ AI is editing your video", () => api.autoEdit(p.id, brief));
    if (r) {
      store.replace(r);
      setPage("edit");
      setSel(null);
      seek(0);
    }
  };

  const applyLibraryFx = (fx: FxItem, t = timeStore.get()) => {
    const { next, label, select } = applyFx(store.project, fx, t, sel);
    if (!label) return;
    store.commit(() => next, label);
    if (select) setSel(select);
  };

  // keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;
      if (e.code === "Space") {
        e.preventDefault();
        playerRef.current?.toggle();
      } else if ((e.key === "Delete" || e.key === "Backspace") && sel) {
        store.commit((c) => deleteSelected(c, sel), `Deleted ${sel.kind}`);
        setSel(null);
      } else if (e.key.toLowerCase() === "s" && !e.ctrlKey) {
        const n = splitAt(store.project, timeStore.get());
        if (n) store.commit(() => n, `Split clip at ${timeStore.get().toFixed(2)}s`);
      } else if (e.ctrlKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.shiftKey ? store.redo() : store.undo();
      } else if (e.ctrlKey && e.key.toLowerCase() === "y") {
        e.preventDefault();
        store.redo();
      } else if (e.key === "=" || e.key === "+") setPps((v) => Math.min(400, v * 1.3));
      else if (e.key === "-") setPps((v) => Math.max(2, v / 1.3));
      else if (e.key === "ArrowLeft") seek(timeStore.get() - 1 / fps);
      else if (e.key === "ArrowRight") seek(timeStore.get() + 1 / fps);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel, store, seek, fps]);

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={onExit}>◆ AI Edit Studio</button>
        <span className="proj-name">{p.name}</span>
        <span className="spacer" />
        <span className="engine">AI: {config?.aiProvider === "rules" ? "Built-in rules (add API key for full AI)" : `${config?.aiProvider} · ${config?.model}`}</span>
        <button className="btn primary" disabled={!p.assets.length} onClick={() => setWizard(true)}>✦ AI Auto-Edit</button>
      </header>

      {page === "media" && <MediaPage store={store} runJob={runJob} onAutoEdit={() => setWizard(true)} />}

      {page === "edit" && (
        <div className="edit-grid">
          <aside className="panel left">
            <div className="tabs">
              <button className={leftTab === "fx" ? "on" : ""} onClick={() => setLeftTab("fx")}>Effects Library</button>
              <button className={leftTab === "media" ? "on" : ""} onClick={() => setLeftTab("media")}>Media Pool</button>
            </div>
            {leftTab === "fx" ? <EffectsLibrary onApply={(fx) => applyLibraryFx(fx)} /> : <MediaPool p={p} />}
          </aside>

          <section className="panel viewer">
            <div className="viewer-head">
              <span>Timeline 1 — {dim.width}×{dim.height} · {p.aspect}</span>
            </div>
            <div className="viewer-stage">
              {p.clips.length ? (
                <div className="player-box" style={{ aspectRatio: `${dim.width} / ${dim.height}` }}>
                  <Player
                    ref={playerRef}
                    component={Main}
                    inputProps={{ project: p, preview: true }}
                    durationInFrames={durationInFrames}
                    compositionWidth={dim.width}
                    compositionHeight={dim.height}
                    fps={fps}
                    style={{ width: "100%", height: "100%" }}
                    clickToPlay
                    doubleClickToFullscreen
                    acknowledgeRemotionLicense
                  />
                </div>
              ) : (
                <div className="empty">No edit yet. Click <b>✦ AI Auto-Edit</b> to let the AI cut your video.</div>
              )}
            </div>
            <Transport playerRef={playerRef} total={total} fps={fps} seek={seek} />
          </section>

          <aside className="panel right">
            <div className="tabs">
              <button className={rightTab === "insp" ? "on" : ""} onClick={() => setRightTab("insp")}>Inspector</button>
              <button className={rightTab === "hist" ? "on" : ""} onClick={() => setRightTab("hist")}>Edit History ({p.history.length})</button>
            </div>
            {rightTab === "insp" ? <Inspector store={store} sel={sel} setSel={setSel} /> : <HistoryPanel store={store} />}
          </aside>

          <section className="panel timeline">
            <div className="tl-toolbar">
              <button className="btn sm" title="Undo (Ctrl+Z)" disabled={!store.canUndo} onClick={store.undo}>↶</button>
              <button className="btn sm" title="Redo (Ctrl+Y)" disabled={!store.canRedo} onClick={store.redo}>↷</button>
              <button className="btn sm" title="Split at playhead (S)" onClick={() => { const n = splitAt(p, timeStore.get()); if (n) store.commit(() => n, "Split clip"); }}>✂ Split</button>
              <button className="btn sm" title="Delete selected (Del)" disabled={!sel} onClick={() => { store.commit((c) => deleteSelected(c, sel), `Deleted ${sel?.kind}`); setSel(null); }}>🗑 Delete</button>
              <span className="legend"><i className="lg ai">✦</i> = AI decision (hover to see why)</span>
              <span className="spacer" />
              <span>Zoom</span>
              <input type="range" min={2} max={400} value={pps} onChange={(e) => setPps(Number(e.target.value))} />
              <span className="dur">{fmtTime(total, fps)}</span>
            </div>
            <Timeline store={store} sel={sel} setSel={setSel} seek={seek} pps={pps} onDropFx={(fx, t) => applyLibraryFx(fx, t)} />
            <ChatBar disabled={!!job || !p.clips.length} onSend={async (msg) => {
              const r = await runJob<Project>("✦ AI is revising your edit", () => api.chat(store.project, msg));
              if (r) { store.replace(r); setSel(null); }
            }} />
          </section>
        </div>
      )}

      {page === "deliver" && <DeliverPage p={p} runJob={runJob} />}

      <nav className="pagebar">
        {(["media", "edit", "deliver"] as Page[]).map((pg) => (
          <button key={pg} className={page === pg ? "on" : ""} onClick={() => setPage(pg)}>
            <span className="pg-ic">{pg === "media" ? "▤" : pg === "edit" ? "✂" : "⇪"}</span>
            {pg[0].toUpperCase() + pg.slice(1)}
          </button>
        ))}
      </nav>

      {wizard && <Wizard onClose={() => setWizard(false)} onDone={startAutoEdit} />}
      {job && <JobOverlay title={job.title} j={job.j} />}
      {error && (
        <div className="toast error" onClick={() => setError(null)}>
          ⚠ {error} <small>(click to dismiss)</small>
        </div>
      )}
    </div>
  );
}

function Transport({ playerRef, total, fps, seek }: { playerRef: React.RefObject<PlayerRef | null>; total: number; fps: number; seek: (t: number) => void }) {
  const t = useTime();
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const pl = playerRef.current;
    if (!pl) return;
    const on = () => setPlaying(true);
    const off = () => setPlaying(false);
    pl.addEventListener("play", on);
    pl.addEventListener("pause", off);
    return () => {
      pl.removeEventListener("play", on);
      pl.removeEventListener("pause", off);
    };
  });
  return (
    <div className="transport">
      <span className="tc">{fmtTime(t, fps)}</span>
      <span className="spacer" />
      <button onClick={() => seek(0)}>⏮</button>
      <button onClick={() => seek(t - 5)}>⏪</button>
      <button className="play" onClick={() => playerRef.current?.toggle()}>{playing ? "⏸" : "▶"}</button>
      <button onClick={() => seek(t + 5)}>⏩</button>
      <button onClick={() => seek(total)}>⏭</button>
      <span className="spacer" />
      <span className="tc dim">{fmtTime(total, fps)}</span>
    </div>
  );
}

function ChatBar({ onSend, disabled }: { onSend: (m: string) => void; disabled: boolean }) {
  const [v, setV] = useState("");
  const send = () => {
    if (!v.trim()) return;
    onSend(v.trim());
    setV("");
  };
  return (
    <div className="chatbar">
      <span className="chat-ic">✦</span>
      <input
        placeholder='Tell the AI what to change… e.g. "make the intro punchier", "add more zooms", "remove the part about pricing"'
        value={v}
        disabled={disabled}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && send()}
      />
      <button className="btn primary" disabled={disabled || !v.trim()} onClick={send}>Send</button>
    </div>
  );
}

function MediaPool({ p }: { p: Project }) {
  return (
    <div className="mediapool">
      {p.assets.map((a) => (
        <div key={a.id} className="asset">
          <video src={(a.previewUrl || a.url) + "#t=1"} preload="metadata" muted />
          <div>
            <b>{a.id} · {a.name}</b>
            <small>{fmtTime(a.duration)} · {a.width}×{a.height} · {a.fps}fps</small>
            {a.transcript && <small className="tr">“{a.transcript.slice(0, 90)}…”</small>}
          </div>
        </div>
      ))}
    </div>
  );
}

function MediaPage({ store, runJob, onAutoEdit }: { store: ReturnType<typeof useProject>; runJob: <T>(title: string, s: () => Promise<{ jobId: string }>) => Promise<T | null>; onAutoEdit: () => void }) {
  const p = store.project;
  const [uploading, setUploading] = useState<number | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const doUpload = async (files: File[]) => {
    const vids = files.filter((f) => f.type.startsWith("video/") || /\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(f.name));
    if (!vids.length) return;
    setUploading(0);
    try {
      const r = await api.upload(p.id, vids, setUploading);
      setUploading(null);
      store.replace(r.project);
      if (r.jobId) {
        await runJob("Creating preview copies", async () => ({ jobId: r.jobId! }));
        store.replace(await api.getProject(p.id));
      }
    } catch (e) {
      setUploading(null);
      alert(String(e));
    }
  };

  const totalRaw = p.assets.reduce((s, a) => s + a.duration, 0);
  return (
    <div className="media-page">
      <div
        className={"dropzone" + (drag ? " drag" : "")}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); doUpload([...e.dataTransfer.files]); }}
        onClick={() => input.current?.click()}
      >
        <input ref={input} type="file" accept="video/*" multiple hidden onChange={(e) => doUpload([...(e.target.files ?? [])])} />
        {uploading !== null ? (
          <>
            <b>Uploading… {Math.round(uploading * 100)}%</b>
            <div className="bar"><div style={{ width: `${uploading * 100}%` }} /></div>
          </>
        ) : (
          <>
            <div className="big-ic">⬆</div>
            <b>Drop your raw, uncut footage here</b>
            <small>All your clips — 1 hour or more is fine. MP4, MOV, MKV, WEBM.</small>
          </>
        )}
      </div>

      {p.assets.length > 0 && (
        <>
          <div className="media-head">
            <h3>Media Pool — {p.assets.length} clips · {fmtTime(totalRaw)} of raw footage</h3>
            <button className="btn primary big" onClick={onAutoEdit}>✦ AI Auto-Edit this footage</button>
          </div>
          <MediaPool p={p} />
        </>
      )}
    </div>
  );
}

function DeliverPage({ p, runJob }: { p: Project; runJob: <T>(title: string, s: () => Promise<{ jobId: string }>) => Promise<T | null> }) {
  const [res, setRes] = useState("1080p");
  const [out, setOut] = useState<string | null>(null);
  const RES = [
    { k: "720p", d: "Fast preview / drafts" },
    { k: "1080p", d: "YouTube standard" },
    { k: "1440p", d: "2K — sharper on big screens" },
    { k: "4K", d: "Maximum quality (slowest)" },
  ];
  const go = async () => {
    setOut(null);
    const r = await runJob<{ url: string }>(`Exporting ${res} video`, () => api.exportVideo(p, res));
    if (r) setOut(r.url);
  };
  return (
    <div className="deliver">
      <div className="deliver-card">
        <h2>Deliver</h2>
        <p className="sub">{p.name} · {p.aspect} · {fmtTime(totalDuration(p))} · MP4 (H.264)</p>
        <div className="res-grid">
          {RES.map((r) => (
            <button key={r.k} className={"res" + (res === r.k ? " on" : "")} onClick={() => setRes(r.k)}>
              <b>{r.k}</b>
              <small>{r.d}</small>
            </button>
          ))}
        </div>
        <button className="btn primary big full" disabled={!p.clips.length} onClick={go}>⇪ Render & Export</button>
        {out && (
          <div className="export-done">
            <video src={out} controls />
            <a className="btn primary full" href={out} download>⬇ Download MP4</a>
          </div>
        )}
      </div>
    </div>
  );
}

function JobOverlay({ title, j }: { title: string; j: Job | null }) {
  return (
    <div className="modal-bg">
      <div className="job">
        <div className="spinner" />
        <h3>{title}</h3>
        <p>{j?.message ?? "Starting…"}</p>
        <div className="bar"><div style={{ width: `${Math.round((j?.progress ?? 0) * 100)}%` }} /></div>
        <small>{Math.round((j?.progress ?? 0) * 100)}%</small>
      </div>
    </div>
  );
}
