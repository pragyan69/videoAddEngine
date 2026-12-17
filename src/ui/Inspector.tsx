import React from "react";
import type { Clip, Project, TextOverlay, ZoomEffect } from "../../shared/types";
import { CATALOG } from "./catalog";
import { deleteSelected, describeSel } from "./ops";
import type { ProjectStore, Selection } from "./store";

const opts = (kind: string) => CATALOG.flatMap((c) => c.items).filter((i) => i.kind === kind);

export function Inspector({ store, sel, setSel }: { store: ProjectStore; sel: Selection; setSel: (s: Selection) => void }) {
  const p = store.project;
  const item = describeSel(p, sel);

  if (!sel || !item) return <ProjectSettings store={store} />;

  const upd = (patch: Record<string, unknown>, label: string) =>
    store.commit((cur) => {
      const key = sel.kind === "clip" ? "clips" : sel.kind === "zoom" ? "zooms" : "texts";
      return { ...cur, [key]: (cur[key] as any[]).map((x) => (x.id === sel.id ? { ...x, ...patch } : x)) } as Project;
    }, label);

  const reason = (item as { reason?: string; source?: string }).reason;
  const isAi = (item as { source?: string }).source === "ai";

  return (
    <div className="inspector">
      <div className="insp-title">
        {sel.kind === "clip" ? "Video Clip" : sel.kind === "zoom" ? "Zoom / Motion" : "Text Overlay"}
        {isAi && <span className="pill ai">✦ AI</span>}
      </div>
      {reason && <div className="reason">Why the AI did this: {reason}</div>}

      {sel.kind === "clip" && <ClipFields c={item as Clip} p={p} upd={upd} store={store} />}
      {sel.kind === "zoom" && <ZoomFields z={item as ZoomEffect} upd={upd} />}
      {sel.kind === "text" && <TextFields t={item as TextOverlay} upd={upd} />}

      <button
        className="btn danger full"
        onClick={() => {
          store.commit((cur) => deleteSelected(cur, sel), `Deleted ${sel.kind}`);
          setSel(null);
        }}
      >
        Delete {sel.kind}
      </button>
    </div>
  );
}

function Num({ label, value, step = 0.1, min, max, onChange }: { label: string; value: number; step?: number; min?: number; max?: number; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="number" step={step} min={min} max={max} value={+value.toFixed(2)} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function Sel({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function ClipFields({ c, p, upd, store }: { c: Clip; p: Project; upd: (x: Record<string, unknown>, l: string) => void; store: ProjectStore }) {
  const a = p.assets.find((x) => x.id === c.assetId);
  return (
    <>
      <div className="kv"><span>Source</span><b>{a?.name}</b></div>
      <Num label="Source In (s)" value={c.srcIn} min={0} onChange={(v) => upd({ srcIn: Math.max(0, Math.min(v, c.srcOut - 0.2)) }, "Trimmed clip in-point")} />
      <Num label="Source Out (s)" value={c.srcOut} onChange={(v) => upd({ srcOut: Math.min(a?.duration ?? v, Math.max(v, c.srcIn + 0.2)) }, "Trimmed clip out-point")} />
      <Sel label="Transition in" value={c.transition} options={opts("transition").map((o) => ({ value: o.type, label: o.label }))} onChange={(v) => upd({ transition: v }, `Transition → ${v}`)} />
      <Num label="Transition length (s)" value={c.transitionDuration} min={0.1} max={2} onChange={(v) => upd({ transitionDuration: v }, "Changed transition length")} />
      <Sel label="Color look" value={c.filter} options={opts("filter").map((o) => ({ value: o.type, label: o.label }))} onChange={(v) => upd({ filter: v }, `Color look → ${v}`)} />
      <label className="field">
        <span>Volume {Math.round(c.volume * 100)}%</span>
        <input type="range" min={0} max={2} step={0.05} value={c.volume} onChange={(e) => upd({ volume: Number(e.target.value) }, "Changed volume")} />
      </label>
      <button className="btn full" onClick={() => store.commit((cur) => ({ ...cur, clips: cur.clips.map((x) => ({ ...x, filter: c.filter })) }), `Applied ${c.filter} to all clips`)}>
        Apply this look to all clips
      </button>
    </>
  );
}

function ZoomFields({ z, upd }: { z: ZoomEffect; upd: (x: Record<string, unknown>, l: string) => void }) {
  return (
    <>
      <Sel label="Type" value={z.type} options={opts("zoom").map((o) => ({ value: o.type, label: o.label }))} onChange={(v) => upd({ type: v }, `Zoom type → ${v}`)} />
      <Num label="Start (s)" value={z.start} min={0} onChange={(v) => upd({ start: Math.max(0, v) }, "Moved zoom")} />
      <Num label="Duration (s)" value={z.duration} min={0.2} onChange={(v) => upd({ duration: Math.max(0.2, v) }, "Changed zoom duration")} />
      <label className="field">
        <span>Intensity {z.intensity.toFixed(2)}x</span>
        <input type="range" min={1.02} max={1.8} step={0.01} value={z.intensity} onChange={(e) => upd({ intensity: Number(e.target.value) }, "Changed zoom intensity")} />
      </label>
    </>
  );
}

function TextFields({ t, upd }: { t: TextOverlay; upd: (x: Record<string, unknown>, l: string) => void }) {
  return (
    <>
      <label className="field">
        <span>Text</span>
        <textarea key={t.id + t.text} rows={3} defaultValue={t.text} onBlur={(e) => e.target.value !== t.text && upd({ text: e.target.value }, `Edited text → "${e.target.value}"`)} />
      </label>
      <Sel label="Style" value={t.style} options={opts("text").map((o) => ({ value: o.type, label: o.label }))} onChange={(v) => upd({ style: v }, `Text style → ${v}`)} />
      <Sel label="Position" value={t.position} options={["top", "center", "bottom"].map((v) => ({ value: v, label: v }))} onChange={(v) => upd({ position: v }, `Text position → ${v}`)} />
      <Num label="Start (s)" value={t.start} min={0} onChange={(v) => upd({ start: Math.max(0, v) }, "Moved text")} />
      <Num label="Duration (s)" value={t.duration} min={0.3} onChange={(v) => upd({ duration: Math.max(0.3, v) }, "Changed text duration")} />
    </>
  );
}

function ProjectSettings({ store }: { store: ProjectStore }) {
  const p = store.project;
  return (
    <div className="inspector">
      <div className="insp-title">Project Settings</div>
      <label className="field">
        <span>Name</span>
        <input key={p.name} defaultValue={p.name} onBlur={(e) => e.target.value !== p.name && store.commit((c) => ({ ...c, name: e.target.value }), "Renamed project")} />
      </label>
      <Sel label="Aspect ratio" value={p.aspect} options={[{ value: "16:9", label: "16:9 YouTube" }, { value: "9:16", label: "9:16 Shorts / Reels" }, { value: "1:1", label: "1:1 Square" }]} onChange={(v) => store.commit((c) => ({ ...c, aspect: v as Project["aspect"] }), `Aspect → ${v}`)} />
      <label className="field row">
        <input type="checkbox" checked={p.captionsEnabled} onChange={(e) => store.commit((c) => ({ ...c, captionsEnabled: e.target.checked }), e.target.checked ? "Captions on" : "Captions off")} />
        <span>Auto captions {p.assets.some((a) => a.words?.length) ? "" : "(needs transcript — add SARVAM_API_KEY)"}</span>
      </label>
      <Sel label="Caption style" value={p.captionStyle} options={[{ value: "bold-pop", label: "Bold Pop" }, { value: "clean", label: "Clean Subtitles" }, { value: "karaoke", label: "Karaoke" }]} onChange={(v) => store.commit((c) => ({ ...c, captionStyle: v as Project["captionStyle"] }), `Caption style → ${v}`)} />
      <div className="hint">Select a clip, zoom or text on the timeline to edit it. Hover any block to see why the AI made that decision.</div>
    </div>
  );
}

export function HistoryPanel({ store }: { store: ProjectStore }) {
  const h = [...store.project.history].reverse();
  return (
    <div className="history">
      <div className="hist-actions">
        <button className="btn" disabled={!store.canUndo} onClick={store.undo}>↶ Undo</button>
        <button className="btn" disabled={!store.canRedo} onClick={store.redo}>↷ Redo</button>
      </div>
      {h.length === 0 && <div className="hint">No edits yet.</div>}
      {h.map((e) => (
        <div key={e.id} className="hist-item">
          <span className={"pill " + e.actor}>{e.actor === "ai" ? "✦ AI" : "You"}</span>
          <span className="hist-text">{e.action}</span>
          <small>{new Date(e.at).toLocaleTimeString()}</small>
        </div>
      ))}
    </div>
  );
}
