import React, { useState } from "react";
import type { Brief } from "../../shared/types";

interface Step {
  key: keyof Brief;
  title: string;
  subtitle: string;
  options: { label: string; hint?: string; icon: string }[];
  multi?: boolean;
  freeOnly?: boolean;
}

const STEPS: Step[] = [
  {
    key: "channelType",
    title: "What kind of YouTube channel is this?",
    subtitle: "The AI edits a tutorial very differently from a vlog.",
    options: [
      { icon: "🎒", label: "Vlog / Lifestyle" },
      { icon: "🎓", label: "Education / Tutorial" },
      { icon: "💻", label: "Tech / Reviews" },
      { icon: "🎙️", label: "Podcast / Talk show" },
      { icon: "🎮", label: "Gaming" },
      { icon: "💰", label: "Finance / Business" },
      { icon: "💪", label: "Fitness / Health" },
      { icon: "😂", label: "Comedy / Entertainment" },
    ],
  },
  {
    key: "format",
    title: "Where will this video go?",
    subtitle: "Sets the aspect ratio and framing.",
    options: [
      { icon: "🖥️", label: "YouTube long-form (16:9)" },
      { icon: "📱", label: "Shorts / Reels / TikTok (9:16)" },
      { icon: "⬛", label: "Square post (1:1)" },
    ],
  },
  {
    key: "targetLength",
    title: "How long should the final video be?",
    subtitle: "The AI picks the best moments from all your raw footage to hit this length.",
    options: [
      { icon: "⚡", label: "30-60 sec" },
      { icon: "⏱️", label: "3-5 min" },
      { icon: "🎬", label: "8-12 min" },
      { icon: "📺", label: "15-20 min" },
      { icon: "✂️", label: "Keep all good parts", hint: "Only remove silences & mistakes" },
    ],
  },
  {
    key: "pacing",
    title: "What editing style do you want?",
    subtitle: "Pacing decides how tight the cuts are.",
    options: [
      { icon: "🚀", label: "Fast & high-energy", hint: "Tight jump cuts, constant motion" },
      { icon: "⚖️", label: "Balanced", hint: "Clean cuts, some breathing room" },
      { icon: "🎞️", label: "Calm & cinematic", hint: "Slower, smooth transitions" },
      { icon: "🧼", label: "Minimal clean cuts", hint: "Just remove the bad parts" },
    ],
  },
  {
    key: "effectsLevel",
    title: "How many effects?",
    subtitle: "Zooms, transitions, motion.",
    options: [
      { icon: "🔥", label: "Heavy", hint: "Zooms on every punchline, flashy transitions" },
      { icon: "✨", label: "Medium" },
      { icon: "🌿", label: "Light", hint: "Subtle and professional" },
    ],
  },
  {
    key: "captions",
    title: "Captions?",
    subtitle: "Auto-generated from your speech.",
    options: [
      { icon: "💥", label: "Bold animated captions", hint: "Word-by-word pop, Shorts style" },
      { icon: "🎤", label: "Karaoke highlight" },
      { icon: "📝", label: "Clean subtitles" },
      { icon: "🚫", label: "No captions" },
    ],
  },
  {
    key: "textOverlays",
    title: "Which text overlays should the AI add?",
    subtitle: "Pick as many as you like.",
    multi: true,
    options: [
      { icon: "🪝", label: "Hook title at the start" },
      { icon: "📌", label: "Key points on screen" },
      { icon: "🔔", label: "Subscribe CTA" },
      { icon: "😀", label: "Emoji reactions" },
      { icon: "🏷️", label: "Name lower-third" },
      { icon: "🚫", label: "None" },
    ],
  },
  {
    key: "colorLook",
    title: "Color look",
    subtitle: "Applied as a grade to your clips.",
    options: [
      { icon: "🌤️", label: "Natural" },
      { icon: "🎥", label: "Cinematic" },
      { icon: "🔆", label: "Warm" },
      { icon: "❄️", label: "Cool" },
      { icon: "🌈", label: "Vivid" },
      { icon: "📼", label: "Vintage" },
      { icon: "⚫", label: "B&W" },
    ],
  },
  {
    key: "language",
    title: "What language do you speak in the video?",
    subtitle: "Used for transcription and captions.",
    options: [
      { icon: "🔎", label: "Auto-detect" },
      { icon: "🇬🇧", label: "English" },
      { icon: "🇮🇳", label: "Hindi" },
      { icon: "🔀", label: "Hinglish" },
      { icon: "🗣️", label: "Tamil" },
      { icon: "🗣️", label: "Telugu" },
      { icon: "🗣️", label: "Marathi" },
      { icon: "🗣️", label: "Bengali" },
    ],
  },
  {
    key: "extra",
    title: "Anything else the editor should know?",
    subtitle: "Optional. Example: \"Cut the part where I talk about my cat\", \"Start with the result first\".",
    options: [],
    freeOnly: true,
  },
];

export function Wizard({ onDone, onClose }: { onDone: (b: Brief) => void; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [custom, setCustom] = useState<Record<string, string>>({});
  const step = STEPS[i];
  const chosen = answers[step.key] ?? [];
  const value = (k: string) => [...(answers[k] ?? []), custom[k]].filter(Boolean).join(", ");
  const canNext = step.freeOnly || chosen.length > 0 || !!custom[step.key]?.trim();

  const toggle = (label: string) => {
    if (step.multi) {
      setAnswers({ ...answers, [step.key]: chosen.includes(label) ? chosen.filter((x) => x !== label) : [...chosen, label] });
    } else {
      setAnswers({ ...answers, [step.key]: [label] });
      setCustom({ ...custom, [step.key]: "" });
      if (i < STEPS.length - 1) setTimeout(() => setI(i + 1), 180);
    }
  };

  const finish = () => {
    const b = Object.fromEntries(STEPS.map((s) => [s.key, value(s.key)])) as unknown as Brief;
    onDone(b);
  };

  return (
    <div className="modal-bg">
      <div className="wizard">
        <div className="wz-top">
          <span>✦ AI Auto-Edit — step {i + 1} of {STEPS.length}</span>
          <button className="x" onClick={onClose}>✕</button>
        </div>
        <div className="wz-progress"><div style={{ width: `${((i + 1) / STEPS.length) * 100}%` }} /></div>
        <h2>{step.title}</h2>
        <p className="sub">{step.subtitle}</p>
        <div className="wz-options">
          {step.options.map((o) => (
            <button key={o.label} className={"wz-opt" + (chosen.includes(o.label) ? " on" : "")} onClick={() => toggle(o.label)}>
              <span className="ic">{o.icon}</span>
              <span>
                <b>{o.label}</b>
                {o.hint && <small>{o.hint}</small>}
              </span>
            </button>
          ))}
        </div>
        {step.freeOnly ? (
          <textarea className="wz-custom" rows={4} placeholder="Write anything…" value={custom[step.key] ?? ""} onChange={(e) => setCustom({ ...custom, [step.key]: e.target.value })} />
        ) : (
          <input
            className="wz-custom"
            placeholder="Not listed? Write your own…"
            value={custom[step.key] ?? ""}
            onChange={(e) => {
              setCustom({ ...custom, [step.key]: e.target.value });
              if (!step.multi && e.target.value) setAnswers({ ...answers, [step.key]: [] });
            }}
          />
        )}
        <div className="wz-nav">
          <button className="btn" disabled={i === 0} onClick={() => setI(i - 1)}>← Back</button>
          {i < STEPS.length - 1 ? (
            <button className="btn primary" disabled={!canNext} onClick={() => setI(i + 1)}>Next →</button>
          ) : (
            <button className="btn primary big" onClick={finish}>✦ Edit my video</button>
          )}
        </div>
      </div>
    </div>
  );
}
