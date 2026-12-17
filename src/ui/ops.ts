import type { Project } from "../../shared/types";
import { clipAtTime, clipLen, totalDuration, uid } from "../../shared/timeline";
import type { FxItem } from "./catalog";
import type { Selection } from "./store";

/** Apply an effect from the library at a timeline time (or to the selected clip). */
export function applyFx(p: Project, fx: FxItem, t: number, sel: Selection): { next: Project; label: string; select?: Selection } {
  const total = totalDuration(p);
  const time = Math.max(0, Math.min(t, Math.max(0, total - 0.3)));
  const targetClipIdx =
    sel?.kind === "clip" ? p.clips.findIndex((c) => c.id === sel.id) : clipAtTime(p.clips, time)?.index ?? -1;

  switch (fx.kind) {
    case "transition": {
      if (targetClipIdx < 0) return { next: p, label: "" };
      const clips = p.clips.map((c, i) =>
        i === targetClipIdx ? { ...c, transition: fx.type, transitionDuration: fx.type === "flash" ? 0.25 : 0.4, source: "user" as const } : c,
      );
      return { next: { ...p, clips }, label: `Added ${fx.label} transition to clip ${targetClipIdx + 1}` };
    }
    case "filter": {
      if (targetClipIdx < 0) return { next: p, label: "" };
      const clips = p.clips.map((c, i) => (i === targetClipIdx ? { ...c, filter: fx.type } : c));
      return { next: { ...p, clips }, label: `Applied ${fx.label} look to clip ${targetClipIdx + 1}` };
    }
    case "zoom": {
      const z = {
        id: uid("z"),
        type: fx.type,
        start: time,
        duration: fx.type === "slow-push" || fx.type === "zoom-out" ? 3 : fx.type === "shake" ? 0.6 : 1.4,
        intensity: fx.type === "shake" ? 1.15 : 1.25,
        source: "user" as const,
      };
      return { next: { ...p, zooms: [...p.zooms, z] }, label: `Added ${fx.label} at ${time.toFixed(1)}s`, select: { kind: "zoom", id: z.id } };
    }
    case "text": {
      const tx = {
        id: uid("t"),
        text: fx.defaultText,
        style: fx.type,
        position: (fx.type === "subscribe" ? "bottom" : fx.type === "lower-third" ? "bottom" : "center") as "bottom" | "center",
        start: time,
        duration: 3,
        source: "user" as const,
      };
      return { next: { ...p, texts: [...p.texts, tx] }, label: `Added ${fx.label} text at ${time.toFixed(1)}s`, select: { kind: "text", id: tx.id } };
    }
  }
}

export function splitAt(p: Project, t: number): Project | null {
  const hit = clipAtTime(p.clips, t);
  if (!hit) return null;
  const c = p.clips[hit.index];
  const local = c.srcIn + (t - hit.start);
  if (local - c.srcIn < 0.1 || c.srcOut - local < 0.1) return null;
  const a = { ...c, srcOut: local };
  const b = { ...c, id: uid("c"), srcIn: local, transition: "none" as const, source: "user" as const, reason: undefined };
  const clips = [...p.clips];
  clips.splice(hit.index, 1, a, b);
  return { ...p, clips };
}

export function deleteSelected(p: Project, sel: Selection): Project {
  if (!sel) return p;
  if (sel.kind === "clip") return { ...p, clips: p.clips.filter((c) => c.id !== sel.id) };
  if (sel.kind === "zoom") return { ...p, zooms: p.zooms.filter((c) => c.id !== sel.id) };
  return { ...p, texts: p.texts.filter((c) => c.id !== sel.id) };
}

export function moveClip(p: Project, id: string, toIndex: number): Project {
  const from = p.clips.findIndex((c) => c.id === id);
  if (from < 0) return p;
  const clips = [...p.clips];
  const [c] = clips.splice(from, 1);
  clips.splice(Math.max(0, Math.min(clips.length, toIndex)), 0, c);
  return { ...p, clips };
}

export const describeSel = (p: Project, sel: Selection) => {
  if (!sel) return null;
  if (sel.kind === "clip") return p.clips.find((c) => c.id === sel.id) ?? null;
  if (sel.kind === "zoom") return p.zooms.find((c) => c.id === sel.id) ?? null;
  return p.texts.find((c) => c.id === sel.id) ?? null;
};

export { clipLen };
