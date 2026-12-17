import type { Aspect, Clip, Project, Word } from "./types";

export const uid = (p = "") =>
  p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);

export const clipLen = (c: Clip) => Math.max(0, c.srcOut - c.srcIn);

/** Timeline start (seconds) of each clip, clips are laid back-to-back on V1. */
export function clipStarts(clips: Clip[]): number[] {
  const out: number[] = [];
  let t = 0;
  for (const c of clips) {
    out.push(t);
    t += clipLen(c);
  }
  return out;
}

export function totalDuration(p: Pick<Project, "clips">): number {
  return p.clips.reduce((a, c) => a + clipLen(c), 0);
}

export function clipAtTime(clips: Clip[], t: number): { index: number; start: number } | null {
  const starts = clipStarts(clips);
  for (let i = 0; i < clips.length; i++) {
    if (t >= starts[i] && t < starts[i] + clipLen(clips[i])) return { index: i, start: starts[i] };
  }
  return clips.length ? { index: clips.length - 1, start: starts[clips.length - 1] } : null;
}

export function dimensions(aspect: Aspect, base = 1080): { width: number; height: number } {
  // base = short side
  const even = (n: number) => Math.round(n / 2) * 2;
  if (aspect === "9:16") return { width: base, height: even((base * 16) / 9) };
  if (aspect === "1:1") return { width: base, height: base };
  return { width: even((base * 16) / 9), height: base };
}

export interface CaptionChunk {
  start: number;
  end: number;
  words: { w: string; s: number; e: number }[]; // timeline times
}

/** Map transcript words (source time) onto the edited timeline and group them into caption chunks. */
export function buildCaptions(p: Pick<Project, "clips" | "assets">, maxWords = 3): CaptionChunk[] {
  const starts = clipStarts(p.clips);
  const assets = new Map(p.assets.map((a) => [a.id, a]));
  const timelineWords: { w: string; s: number; e: number }[] = [];
  p.clips.forEach((c, i) => {
    const words: Word[] = assets.get(c.assetId)?.words ?? [];
    for (const wd of words) {
      if (wd.s >= c.srcIn - 0.05 && wd.e <= c.srcOut + 0.15) {
        const s = starts[i] + Math.max(0, wd.s - c.srcIn);
        const e = Math.min(starts[i] + clipLen(c), starts[i] + (wd.e - c.srcIn));
        if (e > s) timelineWords.push({ w: wd.w, s, e });
      }
    }
  });
  const chunks: CaptionChunk[] = [];
  let cur: CaptionChunk | null = null;
  for (const w of timelineWords) {
    const gap = cur ? w.s - cur.end : 0;
    const endsSentence = cur?.words.length && /[.!?।]$/.test(cur.words[cur.words.length - 1].w);
    if (!cur || cur.words.length >= maxWords || gap > 0.6 || endsSentence) {
      cur = { start: w.s, end: w.e, words: [w] };
      chunks.push(cur);
    } else {
      cur.words.push(w);
      cur.end = w.e;
    }
  }
  return chunks;
}

export const fmtTime = (sec: number, fps = 30) => {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  const f = Math.floor((s % 1) * fps);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(h)}:${p(m)}:${p(ss)}:${p(f)}`;
};
