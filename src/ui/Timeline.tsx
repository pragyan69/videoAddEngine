import React, { useEffect, useMemo, useRef } from "react";
import type { Project } from "../../shared/types";
import { buildCaptions, clipAtTime, clipLen, clipStarts, totalDuration } from "../../shared/timeline";
import type { FxItem } from "./catalog";
import { moveClip } from "./ops";
import { type ProjectStore, type Selection, useTime } from "./store";

const HEAD = 86;

interface Props {
  store: ProjectStore;
  sel: Selection;
  setSel: (s: Selection) => void;
  seek: (t: number) => void;
  pps: number;
  onDropFx: (fx: FxItem, t: number) => void;
}

export function Timeline({ store, sel, setSel, seek, pps, onDropFx }: Props) {
  const p = store.project;
  const scrollRef = useRef<HTMLDivElement>(null);
  const total = totalDuration(p);
  const starts = useMemo(() => clipStarts(p.clips), [p.clips]);
  const captions = useMemo(() => (p.captionsEnabled ? buildCaptions(p) : []), [p.captionsEnabled, p.clips, p.assets]);
  const width = HEAD + (total + 15) * pps;

  const timeAt = (clientX: number) => {
    const el = scrollRef.current!;
    const r = el.getBoundingClientRect();
    return Math.max(0, (clientX - r.left + el.scrollLeft - HEAD) / pps);
  };

  type Kind = "move" | "l" | "r";
  const drag = (e: React.PointerEvent, target: NonNullable<Selection>, kind: Kind) => {
    e.stopPropagation();
    e.preventDefault();
    setSel(target);
    const x0 = e.clientX;
    const orig = structuredClone(store.project);
    let moved = false;
    store.begin();
    const onMove = (ev: PointerEvent) => {
      const dt = (ev.clientX - x0) / pps;
      if (Math.abs(ev.clientX - x0) > 3) moved = true;
      if (!moved) return;
      if (target.kind === "clip" && kind === "move") return; // reorder on release
      store.live((cur) => resize(cur, orig, target, kind, dt));
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (moved && target.kind === "clip" && kind === "move") {
        const hit = clipAtTime(orig.clips, timeAt(ev.clientX));
        if (hit) store.live((cur) => moveClip(cur, target.id, hit.index));
      }
      store.end(labelFor(target, kind));
      if (!moved) seek(timeAt(ev.clientX));
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const scrub = (e: React.PointerEvent) => {
    seek(timeAt(e.clientX));
    const onMove = (ev: PointerEvent) => seek(timeAt(ev.clientX));
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const drop = (e: React.DragEvent) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData("application/x-fx");
    if (raw) onDropFx(JSON.parse(raw), timeAt(e.clientX));
  };

  const step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((s) => s * pps >= 70) ?? 600;
  const ticks: number[] = [];
  for (let t = 0; t <= total + 15; t += step) ticks.push(t);

  const isSel = (kind: string, id: string) => sel?.kind === kind && sel.id === id;
  const asset = (id: string) => p.assets.find((a) => a.id === id);

  return (
    <div className="tl-scroll" ref={scrollRef} onDragOver={(e) => e.preventDefault()} onDrop={drop}>
      <div className="tl-content" style={{ width }}>
        <div className="tl-row tl-ruler" onPointerDown={scrub}>
          <div className="tl-head">TIMECODE</div>
          {ticks.map((t) => (
            <div key={t} className="tick" style={{ left: HEAD + t * pps }}>
              <span>{fmtShort(t)}</span>
            </div>
          ))}
        </div>

        <Row name="T1" sub="Text" onBg={scrub}>
          {p.texts.map((t) => (
            <Block key={t.id} cls="blk text" sel={isSel("text", t.id)} left={t.start * pps} w={t.duration * pps}
              ai={t.source === "ai"} title={t.reason} onDrag={(e, k) => drag(e, { kind: "text", id: t.id }, k)}>
              <b>T</b> {t.text}
            </Block>
          ))}
        </Row>

        <Row name="FX" sub="Zoom" onBg={scrub}>
          {p.zooms.map((z) => (
            <Block key={z.id} cls="blk fx" sel={isSel("zoom", z.id)} left={z.start * pps} w={z.duration * pps}
              ai={z.source === "ai"} title={z.reason} onDrag={(e, k) => drag(e, { kind: "zoom", id: z.id }, k)}>
              ⤢ {z.type} {z.intensity.toFixed(2)}x
            </Block>
          ))}
        </Row>

        <Row name="V1" sub="Video" tall onBg={scrub}>
          {p.clips.map((c, i) => (
            <Block key={c.id} cls={`blk clip f-${c.filter}`} sel={isSel("clip", c.id)} left={starts[i] * pps} w={clipLen(c) * pps}
              ai={c.source === "ai"} title={c.reason} onDrag={(e, k) => drag(e, { kind: "clip", id: c.id }, k)}>
              {c.transition !== "none" && <span className="tr-mark" title={`Transition: ${c.transition}`}>◆</span>}
              <span className="clip-name">{asset(c.assetId)?.name ?? c.assetId}</span>
              <span className="clip-meta">{c.srcIn.toFixed(1)}–{c.srcOut.toFixed(1)}s{c.filter !== "none" ? ` · ${c.filter}` : ""}</span>
            </Block>
          ))}
        </Row>

        {p.captionsEnabled && (
          <Row name="CC" sub="Captions" onBg={scrub}>
            {captions.map((c, i) => (
              <div key={i} className="blk cap" style={{ left: HEAD + c.start * pps, width: Math.max(2, (c.end - c.start) * pps) }}>
                {c.words.map((w) => w.w).join(" ")}
              </div>
            ))}
          </Row>
        )}

        <Row name="A1" sub="Audio" onBg={scrub}>
          {p.clips.map((c, i) => (
            <div key={c.id} className={"blk audio" + (isSel("clip", c.id) ? " sel" : "")} style={{ left: HEAD + starts[i] * pps, width: clipLen(c) * pps }} />
          ))}
        </Row>

        <Playhead pps={pps} scrollRef={scrollRef} />
      </div>
    </div>
  );
}

function resize(cur: Project, orig: Project, target: NonNullable<Selection>, kind: "move" | "l" | "r", dt: number): Project {
  if (target.kind === "clip") {
    const o = orig.clips.find((c) => c.id === target.id)!;
    const dur = orig.assets.find((a) => a.id === o.assetId)?.duration ?? o.srcOut;
    return {
      ...cur,
      clips: cur.clips.map((c) => {
        if (c.id !== target.id) return c;
        if (kind === "l") return { ...c, srcIn: Math.max(0, Math.min(o.srcOut - 0.2, o.srcIn + dt)) };
        return { ...c, srcOut: Math.min(dur, Math.max(o.srcIn + 0.2, o.srcOut + dt)) };
      }),
    };
  }
  const key = target.kind === "zoom" ? "zooms" : "texts";
  const o = (orig[key] as { id: string; start: number; duration: number }[]).find((x) => x.id === target.id)!;
  const upd = (x: any) => {
    if (x.id !== target.id) return x;
    if (kind === "move") return { ...x, start: Math.max(0, o.start + dt) };
    if (kind === "l") {
      const start = Math.max(0, Math.min(o.start + o.duration - 0.2, o.start + dt));
      return { ...x, start, duration: o.duration - (start - o.start) };
    }
    return { ...x, duration: Math.max(0.2, o.duration + dt) };
  };
  return { ...cur, [key]: (cur[key] as any[]).map(upd) } as Project;
}

const labelFor = (t: NonNullable<Selection>, k: string) =>
  `${k === "move" ? (t.kind === "clip" ? "Reordered" : "Moved") : "Trimmed"} ${t.kind}`;

function Row({ name, sub, tall, children, onBg }: { name: string; sub: string; tall?: boolean; children: React.ReactNode; onBg: (e: React.PointerEvent) => void }) {
  return (
    <div className={"tl-row" + (tall ? " tall" : "")} onPointerDown={onBg}>
      <div className="tl-head">
        <b>{name}</b>
        <small>{sub}</small>
      </div>
      {children}
    </div>
  );
}

function Block(props: {
  cls: string;
  sel: boolean;
  left: number;
  w: number;
  ai: boolean;
  title?: string;
  children: React.ReactNode;
  onDrag: (e: React.PointerEvent, k: "move" | "l" | "r") => void;
}) {
  return (
    <div
      className={props.cls + (props.sel ? " sel" : "")}
      style={{ left: HEAD + props.left, width: Math.max(4, props.w) }}
      title={props.title ? `AI: ${props.title}` : undefined}
      onPointerDown={(e) => props.onDrag(e, "move")}
    >
      <div className="h l" onPointerDown={(e) => props.onDrag(e, "l")} />
      {props.ai && <span className="ai-badge">✦</span>}
      <div className="blk-inner">{props.children}</div>
      <div className="h r" onPointerDown={(e) => props.onDrag(e, "r")} />
    </div>
  );
}

function Playhead({ pps, scrollRef }: { pps: number; scrollRef: React.RefObject<HTMLDivElement | null> }) {
  const t = useTime();
  const x = HEAD + t * pps;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (x > el.scrollLeft + el.clientWidth - 40 || x < el.scrollLeft + HEAD) el.scrollLeft = Math.max(0, x - HEAD - 100);
  }, [x, scrollRef]);
  return <div className="playhead" style={{ left: x }} />;
}

const fmtShort = (t: number) => {
  const m = Math.floor(t / 60);
  const s = t % 60;
  return `${m}:${(s < 10 ? "0" : "") + (Number.isInteger(s) ? s : s.toFixed(1))}`;
};
