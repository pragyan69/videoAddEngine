import Anthropic from "@anthropic-ai/sdk";
import type {
  Brief,
  Clip,
  FilterType,
  Project,
  ServerConfig,
  TextOverlay,
  TextStyle,
  TransitionType,
  ZoomEffect,
  ZoomType,
} from "../shared/types";
import { clipAtTime, clipLen, clipStarts, totalDuration, uid } from "../shared/timeline";

// ---------- Provider config ----------

export function getConfig(): ServerConfig {
  const pref = (process.env.AI_PROVIDER || "auto").toLowerCase();
  const hasClaude = !!process.env.ANTHROPIC_API_KEY;
  const hasSarvam = !!process.env.SARVAM_API_KEY;
  let aiProvider: ServerConfig["aiProvider"] = "rules";
  if (pref === "claude" && hasClaude) aiProvider = "claude";
  else if (pref === "sarvam" && hasSarvam) aiProvider = "sarvam";
  else if (pref === "rules") aiProvider = "rules";
  else if (hasClaude) aiProvider = "claude";
  else if (hasSarvam) aiProvider = "sarvam";
  const model =
    aiProvider === "claude"
      ? process.env.CLAUDE_MODEL || "claude-opus-5-5"
      : aiProvider === "sarvam"
        ? process.env.SARVAM_MODEL || "sarvam-105b"
        : "built-in rules";
  return { aiProvider, transcription: hasSarvam ? "sarvam" : "none", model };
}

// ---------- The plan format the AI reads & writes ----------

export interface Plan {
  title?: string;
  summary?: string;
  clips: { asset: string; in: number; out: number; transition?: string; filter?: string; reason?: string }[];
  zooms?: { clip: number; at: number; duration: number; type: string; intensity?: number; reason?: string }[];
  texts?: { clip: number; at: number; duration: number; text: string; style: string; position?: string; reason?: string }[];
  captions?: boolean;
  captionStyle?: string;
  aspect?: string;
}

const TRANSITIONS: TransitionType[] = ["none", "fade", "flash", "slide-left", "slide-up", "zoom-in", "whip", "blur"];
const ZOOMS: ZoomType[] = ["punch-in", "slow-push", "zoom-out", "shake"];
const TEXT_STYLES: TextStyle[] = ["hook", "title", "key-point", "lower-third", "emoji-pop", "subscribe"];
const FILTERS: FilterType[] = ["none", "cinematic", "warm", "cool", "bw", "vivid", "vintage"];

const SYSTEM = `You are a world-class YouTube video editor. You receive transcripts (with timestamps) of a creator's RAW footage plus their editing brief, and you return an edit plan as JSON.

Your job:
1. Pick the BEST parts of the footage: strong hook first, cut silences, mistakes, repeated takes ("let me say that again"), filler, rambling. Keep the story coherent. Prefer the LAST good take when a line is repeated.
2. Respect the target length from the brief.
3. Add zooms on emphasis/punchlines, text overlays for the hook and key points, transitions only where they help (jump cuts with "none" are normal for talking-head videos).
4. Every decision gets a short "reason" (shown to the user in the editor).

Cut precisely at segment boundaries; leave ~0.1s breathing room. Clips play in the order you list them (you may reorder for a better hook).

Return ONLY a JSON object, no prose, in exactly this format:
{
  "title": "suggested video title",
  "summary": "1-2 sentences on the edit",
  "aspect": "16:9" | "9:16" | "1:1",
  "captions": true|false,
  "captionStyle": "bold-pop" | "clean" | "karaoke",
  "clips": [ { "asset": "A1", "in": 12.30, "out": 18.75, "transition": "${TRANSITIONS.join('"|"')}", "filter": "${FILTERS.join('"|"')}", "reason": "..." } ],
  "zooms": [ { "clip": 0, "at": 1.2, "duration": 1.5, "type": "${ZOOMS.join('"|"')}", "intensity": 1.25, "reason": "..." } ],
  "texts": [ { "clip": 0, "at": 0.0, "duration": 2.5, "text": "SHORT PUNCHY TEXT", "style": "${TEXT_STYLES.join('"|"')}", "position": "top"|"center"|"bottom", "reason": "..." } ]
}
"in"/"out" are seconds in the SOURCE asset. For zooms/texts, "clip" is the index into your clips array and "at" is seconds from that clip's start. intensity is 1.05-1.6. Text overlays: max ~6 words, in the language of the video.`;

// ---------- Context building ----------

function segmentsFor(a: Project["assets"][number]): string {
  if (a.words?.length) {
    const lines: string[] = [];
    let cur: { s: number; e: number; t: string[] } | null = null;
    for (const w of a.words) {
      const gap = cur ? w.s - cur.e : 0;
      if (!cur || gap > 0.7 || w.e - cur.s > 12 || /[.!?।]$/.test(cur.t[cur.t.length - 1] ?? "")) {
        if (cur) lines.push(`[${cur.s.toFixed(2)}-${cur.e.toFixed(2)}] ${cur.t.join(" ")}`);
        cur = { s: w.s, e: w.e, t: [w.w] };
      } else {
        cur.t.push(w.w);
        cur.e = w.e;
      }
    }
    if (cur) lines.push(`[${cur.s.toFixed(2)}-${cur.e.toFixed(2)}] ${cur.t.join(" ")}`);
    return lines.join("\n");
  }
  // No transcript: give speech regions derived from silence detection.
  return speechRegions(a)
    .map((r) => `[${r.s.toFixed(2)}-${r.e.toFixed(2)}] (speech/activity, no transcript)`)
    .join("\n");
}

export function speechRegions(a: Project["assets"][number], pad = 0.12): { s: number; e: number }[] {
  const sil = (a.silences ?? []).map((x) => ({ s: x.s, e: Math.min(x.e, a.duration) }));
  const out: { s: number; e: number }[] = [];
  let t = 0;
  for (const x of sil) {
    if (x.s - t > 0.25) out.push({ s: Math.max(0, t - pad), e: Math.min(a.duration, x.s + pad) });
    t = x.e;
  }
  if (a.duration - t > 0.25) out.push({ s: Math.max(0, t - pad), e: a.duration });
  if (!out.length) out.push({ s: 0, e: a.duration });
  return out;
}

export function briefText(b?: Brief): string {
  if (!b) return "No brief given — make a clean, engaging YouTube edit.";
  return [
    `Channel type: ${b.channelType}`,
    `Format: ${b.format}`,
    `Target length: ${b.targetLength}`,
    `Pacing / style: ${b.pacing}`,
    `Effects level: ${b.effectsLevel}`,
    `Captions: ${b.captions}`,
    `Text overlays wanted: ${b.textOverlays}`,
    `Color look: ${b.colorLook}`,
    `Video language: ${b.language}`,
    b.extra ? `Extra instructions: ${b.extra}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function footageText(p: Project): string {
  return p.assets
    .map((a) => `### Asset ${a.id} — "${a.name}" — duration ${a.duration.toFixed(2)}s, ${a.width}x${a.height}\n${segmentsFor(a)}`)
    .join("\n\n");
}

export function planFromProject(p: Project): Plan {
  const loc = (t: number) => {
    const c = clipAtTime(p.clips, t);
    return c ? { clip: c.index, at: +(t - c.start).toFixed(2) } : { clip: 0, at: 0 };
  };
  return {
    aspect: p.aspect,
    captions: p.captionsEnabled,
    captionStyle: p.captionStyle,
    clips: p.clips.map((c) => ({ asset: c.assetId, in: +c.srcIn.toFixed(2), out: +c.srcOut.toFixed(2), transition: c.transition, filter: c.filter, reason: c.reason })),
    zooms: p.zooms.map((z) => ({ ...loc(z.start), duration: z.duration, type: z.type, intensity: z.intensity, reason: z.reason })),
    texts: p.texts.map((t) => ({ ...loc(t.start), duration: t.duration, text: t.text, style: t.style, position: t.position, reason: t.reason })),
  };
}

// ---------- LLM calls ----------

async function callClaude(userText: string): Promise<string> {
  const client = new Anthropic();
  const params: any = {
    model: getConfig().model,
    max_tokens: 64000,
    thinking: { type: "adaptive" },
    output_config: { effort: process.env.CLAUDE_EFFORT || "medium" },
    system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: userText }],
    // Server-side fallback: if a request is declined by a safety classifier, retry on a fallback model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  };
  const stream = client.beta.messages.stream(params);
  const msg: any = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw new Error("Claude declined this request.");
  if (msg.stop_reason === "max_tokens") throw new Error("Edit plan was too long (hit max_tokens).");
  return msg.content
    .filter((b: any) => b.type === "text")
    .map((b: any) => b.text)
    .join("");
}

async function callSarvam(userText: string): Promise<string> {
  const res = await fetch("https://api.sarvam.ai/v1/chat/completions", {
    method: "POST",
    headers: { "api-subscription-key": process.env.SARVAM_API_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: getConfig().model,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: userText },
      ],
      max_tokens: 16000,
      response_format: { type: "json_object" },
    }),
  });
  if (!res.ok) throw new Error(`Sarvam chat ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const j: any = await res.json();
  return j.choices?.[0]?.message?.content ?? "";
}

function parsePlan(text: string): Plan {
  const cleaned = text.replace(/```(?:json)?/g, "");
  const a = cleaned.indexOf("{");
  const b = cleaned.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("AI did not return JSON. Got: " + text.slice(0, 200));
  const plan = JSON.parse(cleaned.slice(a, b + 1));
  if (!Array.isArray(plan.clips)) throw new Error("AI plan has no clips array");
  return plan;
}

export async function aiPlan(p: Project, instruction?: string): Promise<Plan> {
  const cfg = getConfig();
  if (cfg.aiProvider === "rules") return instruction ? rulesRevise(p, instruction) : rulesPlan(p);
  let user = `## Editing brief\n${briefText(p.brief)}\n\n## Raw footage transcripts\n${footageText(p)}`;
  if (instruction) {
    user += `\n\n## Current edit plan\n${JSON.stringify(planFromProject(p))}\n\n## The creator asks for this change\n"${instruction}"\n\nReturn the COMPLETE updated plan (same JSON format), changing only what is needed for this request.`;
  } else {
    user += `\n\nCreate the edit plan now.`;
  }
  const text = cfg.aiProvider === "claude" ? await callClaude(user) : await callSarvam(user);
  return parsePlan(text);
}

// ---------- Apply a plan to the project (validates everything the AI said) ----------

const pick = <T extends string>(v: unknown, list: readonly T[], dflt: T): T =>
  list.includes(v as T) ? (v as T) : dflt;

export function applyPlan(p: Project, plan: Plan): Project {
  const assets = new Map(p.assets.map((a) => [a.id, a]));
  const clips: Clip[] = [];
  for (const c of plan.clips) {
    const a = assets.get(String(c.asset)) ?? p.assets[0];
    if (!a) continue;
    const srcIn = Math.max(0, Math.min(Number(c.in) || 0, a.duration));
    const srcOut = Math.max(0, Math.min(Number(c.out) || 0, a.duration));
    if (srcOut - srcIn < 0.2) continue;
    const transition = pick(c.transition, TRANSITIONS, "none");
    clips.push({
      id: uid("c"),
      assetId: a.id,
      srcIn,
      srcOut,
      transition,
      transitionDuration: transition === "flash" ? 0.25 : 0.4,
      filter: pick(c.filter, FILTERS, "none"),
      volume: 1,
      source: "ai",
      reason: c.reason,
    });
  }
  const starts = clipStarts(clips);
  const total = clips.reduce((s, c) => s + clipLen(c), 0);
  const at = (clip: number, off: number) => {
    const i = Math.max(0, Math.min(clips.length - 1, Math.floor(Number(clip) || 0)));
    return Math.max(0, Math.min(total - 0.2, (starts[i] ?? 0) + (Number(off) || 0)));
  };
  const zooms: ZoomEffect[] = (plan.zooms ?? []).map((z) => ({
    id: uid("z"),
    type: pick(z.type, ZOOMS, "punch-in"),
    start: at(z.clip, z.at),
    duration: Math.max(0.3, Math.min(10, Number(z.duration) || 1.2)),
    intensity: Math.max(1.02, Math.min(1.8, Number(z.intensity) || 1.2)),
    source: "ai",
    reason: z.reason,
  }));
  const texts: TextOverlay[] = (plan.texts ?? [])
    .filter((t) => t.text)
    .map((t) => ({
      id: uid("t"),
      text: String(t.text),
      style: pick(t.style, TEXT_STYLES, "key-point"),
      position: pick(t.position, ["top", "center", "bottom"] as const, "center"),
      start: at(t.clip, t.at),
      duration: Math.max(0.5, Math.min(15, Number(t.duration) || 2.5)),
      source: "ai",
      reason: t.reason,
    }));
  return {
    ...p,
    aspect: pick(plan.aspect, ["16:9", "9:16", "1:1"] as const, p.aspect),
    captionsEnabled: typeof plan.captions === "boolean" ? plan.captions : p.captionsEnabled,
    captionStyle: pick(plan.captionStyle, ["bold-pop", "clean", "karaoke"] as const, p.captionStyle),
    clips,
    zooms,
    texts,
    name: p.name === "Untitled project" && plan.title ? plan.title : p.name,
  };
}

// ---------- Built-in rules editor (works with zero API keys) ----------

export function targetSeconds(s = ""): number {
  const t = s.toLowerCase();
  if (/keep all|everything|full/.test(t)) return Infinity;
  const nums = (t.match(/\d+(\.\d+)?/g) ?? []).map(Number);
  if (!nums.length) return Infinity;
  const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
  return /min/.test(t) ? avg * 60 : avg;
}

function rulesPlan(p: Project): Plan {
  const b = p.brief;
  const target = targetSeconds(b?.targetLength);
  const heavy = /heavy|high|fast/i.test(`${b?.effectsLevel} ${b?.pacing}`);
  const light = /light|minimal|calm/i.test(`${b?.effectsLevel} ${b?.pacing}`);
  const look = (b?.colorLook || "").toLowerCase();
  const filter = FILTERS.find((f) => f !== "none" && look.includes(f === "bw" ? "b&w" : f)) ?? (look.includes("black") ? "bw" : "none");

  const clips: Plan["clips"] = [];
  let used = 0;
  for (const a of p.assets) {
    for (const r of speechRegions(a)) {
      if (used >= target) break;
      const len = Math.min(r.e - r.s, target - used);
      if (len < 0.4) continue;
      clips.push({ asset: a.id, in: r.s, out: r.s + len, transition: "none", filter, reason: "Kept speech, removed silence around it" });
      used += len;
    }
  }
  if (heavy) clips.forEach((c, i) => i > 0 && i % 5 === 0 && (c.transition = i % 10 === 0 ? "whip" : "flash"));
  else if (!light) clips.forEach((c, i) => i > 0 && i % 8 === 0 && (c.transition = "fade"));

  const zooms: NonNullable<Plan["zooms"]> = [];
  const every = heavy ? 4 : light ? 14 : 8;
  let t = 1.5;
  const starts: number[] = [];
  clips.reduce((s, c) => (starts.push(s), s + (c.out - c.in)), 0);
  while (t < used - 1) {
    let idx = starts.findIndex((s, i) => t >= s && t < s + (clips[i].out - clips[i].in));
    if (idx < 0) break;
    const kind = zooms.length % 3 === 2 ? "slow-push" : "punch-in";
    zooms.push({ clip: idx, at: t - starts[idx], duration: kind === "slow-push" ? 3 : 1.4, type: kind, intensity: heavy ? 1.3 : 1.15, reason: "Keeps visual energy up" });
    t += every;
  }

  const texts: NonNullable<Plan["texts"]> = [];
  const wantText = (b?.textOverlays || "").toLowerCase();
  const firstWords = p.assets[0]?.words?.slice(0, 6).map((w) => w.w).join(" ");
  if (!/none/.test(wantText) && clips.length) {
    texts.push({ clip: 0, at: 0.2, duration: 2.5, text: (firstWords || "WATCH TILL THE END").toUpperCase(), style: "hook", position: "center", reason: "Hook in the first seconds" });
    if (/subscribe|cta/.test(wantText) && used > 20) {
      const mid = clipAtTime(clips.map((c) => ({ srcIn: c.in, srcOut: c.out }) as Clip), used * 0.4);
      if (mid) texts.push({ clip: mid.index, at: 0.5, duration: 3, text: "SUBSCRIBE", style: "subscribe", position: "bottom", reason: "Subscribe CTA after viewers are hooked" });
    }
  }
  const capPref = (b?.captions || "").toLowerCase();
  return {
    clips,
    zooms,
    texts,
    captions: !/no|none|off/.test(capPref) && p.assets.some((a) => a.words?.length),
    captionStyle: /clean|simple/.test(capPref) ? "clean" : /karaoke/.test(capPref) ? "karaoke" : "bold-pop",
    aspect: /9:16|short|reel|vertical/i.test(b?.format ?? "") ? "9:16" : /1:1|square/i.test(b?.format ?? "") ? "1:1" : "16:9",
  };
}

/** Tiny keyword-based reviser for when no AI key is configured. */
function rulesRevise(p: Project, instruction: string): Plan {
  const plan = planFromProject(p);
  const s = instruction.toLowerCase();
  if (/(more|add).*(zoom)/.test(s)) {
    const total = totalDuration(p);
    for (let t = 2; t < total; t += 5) {
      const c = clipAtTime(p.clips, t);
      if (c) plan.zooms!.push({ clip: c.index, at: t - c.start, duration: 1.2, type: "punch-in", intensity: 1.25, reason: "You asked for more zooms" });
    }
  }
  if (/(remove|no|less).*(zoom)/.test(s)) plan.zooms = [];
  if (/(remove|no).*(text)/.test(s)) plan.texts = [];
  if (/(no|remove|disable).*caption/.test(s)) plan.captions = false;
  else if (/caption/.test(s)) plan.captions = true;
  for (const f of FILTERS) if (s.includes(f === "bw" ? "black and white" : f)) plan.clips.forEach((c) => (c.filter = f));
  if (/vertical|short|9:16/.test(s)) plan.aspect = "9:16";
  return plan;
}
