import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { FilterType, TextOverlay, TransitionType, ZoomEffect, CaptionStyle } from "../../shared/types";
import type { CaptionChunk } from "../../shared/timeline";

export const FILTER_CSS: Record<FilterType, string> = {
  none: "none",
  cinematic: "contrast(1.12) saturate(0.85) sepia(0.12) brightness(0.95)",
  warm: "sepia(0.25) saturate(1.2) hue-rotate(-8deg)",
  cool: "saturate(1.05) hue-rotate(12deg) brightness(1.02)",
  bw: "grayscale(1) contrast(1.15)",
  vivid: "saturate(1.45) contrast(1.08)",
  vintage: "sepia(0.45) contrast(0.9) brightness(1.05) saturate(0.8)",
};

const easeOut = Easing.out(Easing.cubic);

/** Style for the incoming clip during its transition. Returns style + optional flash overlay opacity. */
export function transitionStyle(
  type: TransitionType,
  frame: number,
  durFrames: number,
): { style: React.CSSProperties; flash: number } {
  if (type === "none" || durFrames <= 0 || frame >= durFrames) return { style: {}, flash: 0 };
  const p = easeOut(Math.min(1, Math.max(0, frame / durFrames)));
  switch (type) {
    case "fade":
      return { style: { opacity: p }, flash: 0 };
    case "flash":
      return { style: {}, flash: 1 - p };
    case "slide-left":
      return { style: { transform: `translateX(${(1 - p) * 100}%)` }, flash: 0 };
    case "slide-up":
      return { style: { transform: `translateY(${(1 - p) * 100}%)` }, flash: 0 };
    case "zoom-in":
      return { style: { transform: `scale(${1.4 - 0.4 * p})`, opacity: Math.min(1, p * 1.5) }, flash: 0 };
    case "whip":
      return { style: { transform: `translateX(${(1 - p) * 60}%)`, filter: `blur(${(1 - p) * 30}px)` }, flash: 0 };
    case "blur":
      return { style: { filter: `blur(${(1 - p) * 30}px)` }, flash: 0 };
  }
  return { style: {}, flash: 0 };
}

/** Combined camera transform from all zoom effects active at time t (seconds). */
export function zoomTransform(zooms: ZoomEffect[], t: number, unit: number): string {
  let scale = 1;
  let tx = 0;
  let ty = 0;
  for (const z of zooms) {
    if (t < z.start || t > z.start + z.duration) continue;
    const local = t - z.start;
    const k = z.intensity - 1;
    const outRamp = interpolate(local, [z.duration - 0.15, z.duration], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    if (z.type === "punch-in") {
      const inRamp = interpolate(local, [0, 0.12], [0, 1], { extrapolateRight: "clamp", easing: easeOut });
      scale *= 1 + k * inRamp * outRamp;
    } else if (z.type === "slow-push") {
      scale *= 1 + k * (local / z.duration);
    } else if (z.type === "zoom-out") {
      scale *= 1 + k * (1 - local / z.duration);
    } else if (z.type === "shake") {
      const mag = Math.max(4, k * 60) * unit * outRamp;
      tx += Math.sin(local * 55) * mag;
      ty += Math.cos(local * 47) * mag * 0.7;
      scale *= 1.04;
    }
  }
  return `translate(${tx}px, ${ty}px) scale(${scale})`;
}

const FONT = "'Inter', 'Segoe UI', 'Noto Sans', Arial, sans-serif";

export const TextLayer: React.FC<{ item: TextOverlay }> = ({ item }) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const u = Math.min(width, height) / 1080;
  const pop = spring({ frame, fps, config: { damping: 12, stiffness: 180 } });
  const fadeOut = interpolate(frame, [durationInFrames - 8, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const justify = item.position === "top" ? "flex-start" : item.position === "bottom" ? "flex-end" : "center";
  const pad = 90 * u;

  let el: React.ReactNode;
  switch (item.style) {
    case "hook":
      el = (
        <div
          style={{
            transform: `scale(${0.6 + 0.4 * pop}) rotate(${(1 - pop) * -4}deg)`,
            background: "#FFE14D",
            color: "#111",
            fontWeight: 900,
            fontSize: 74 * u,
            padding: `${14 * u}px ${30 * u}px`,
            borderRadius: 14 * u,
            textTransform: "uppercase",
            boxShadow: `0 ${10 * u}px ${30 * u}px rgba(0,0,0,.45)`,
            maxWidth: "86%",
            textAlign: "center",
            lineHeight: 1.1,
          }}
        >
          {item.text}
        </div>
      );
      break;
    case "title":
      el = (
        <div
          style={{
            opacity: pop,
            transform: `translateY(${(1 - pop) * 40 * u}px)`,
            color: "#fff",
            fontWeight: 800,
            fontSize: 92 * u,
            textShadow: `0 ${6 * u}px ${24 * u}px rgba(0,0,0,.7)`,
            textAlign: "center",
            maxWidth: "90%",
            lineHeight: 1.05,
          }}
        >
          {item.text}
        </div>
      );
      break;
    case "key-point":
      el = (
        <div
          style={{
            transform: `translateX(${(1 - pop) * -120 * u}px)`,
            opacity: pop,
            background: "rgba(10,12,20,.82)",
            color: "#fff",
            borderLeft: `${10 * u}px solid #3B82F6`,
            fontWeight: 700,
            fontSize: 54 * u,
            padding: `${18 * u}px ${28 * u}px`,
            borderRadius: 10 * u,
            maxWidth: "80%",
          }}
        >
          {item.text}
        </div>
      );
      break;
    case "lower-third":
      return (
        <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "flex-start", padding: pad, opacity: fadeOut }}>
          <div
            style={{
              transform: `translateX(${(1 - pop) * -110}%)`,
              background: "linear-gradient(90deg,#E11D48,#9333EA)",
              color: "#fff",
              fontWeight: 800,
              fontSize: 46 * u,
              padding: `${14 * u}px ${30 * u}px`,
              borderRadius: 8 * u,
              fontFamily: FONT,
            }}
          >
            {item.text}
          </div>
        </AbsoluteFill>
      );
    case "emoji-pop":
      el = (
        <div style={{ fontSize: 200 * u, transform: `scale(${pop}) rotate(${(1 - pop) * 30}deg)` }}>{item.text}</div>
      );
      break;
    case "subscribe": {
      const pulse = 1 + 0.05 * Math.sin(frame / 4);
      el = (
        <div
          style={{
            transform: `scale(${pop * pulse})`,
            background: "#FF0033",
            color: "#fff",
            fontWeight: 900,
            fontSize: 56 * u,
            padding: `${18 * u}px ${44 * u}px`,
            borderRadius: 999,
            boxShadow: `0 ${8 * u}px ${30 * u}px rgba(255,0,51,.5)`,
          }}
        >
          🔔 {item.text || "SUBSCRIBE"}
        </div>
      );
      break;
    }
  }
  return (
    <AbsoluteFill
      style={{ justifyContent: justify, alignItems: "center", padding: pad, opacity: fadeOut, fontFamily: FONT }}
    >
      {el}
    </AbsoluteFill>
  );
};

export const CaptionLayer: React.FC<{ chunks: CaptionChunk[]; style: CaptionStyle; t: number }> = ({
  chunks,
  style,
  t,
}) => {
  const { width, height } = useVideoConfig();
  const u = Math.min(width, height) / 1080;
  const chunk = chunks.find((c) => t >= c.start && t <= c.end + 0.15);
  if (!chunk) return null;
  const vertical = height > width;
  const base: React.CSSProperties = {
    position: "absolute",
    left: "6%",
    right: "6%",
    bottom: vertical ? "26%" : "9%",
    textAlign: "center",
    fontFamily: FONT,
    lineHeight: 1.15,
  };
  if (style === "clean") {
    return (
      <div style={base}>
        <span
          style={{
            background: "rgba(0,0,0,.65)",
            color: "#fff",
            fontSize: 44 * u,
            fontWeight: 600,
            padding: `${6 * u}px ${16 * u}px`,
            borderRadius: 8 * u,
          }}
        >
          {chunk.words.map((w) => w.w).join(" ")}
        </span>
      </div>
    );
  }
  return (
    <div style={base}>
      {chunk.words.map((w, i) => {
        const active = t >= w.s && t <= w.e + 0.05;
        const spoken = t >= w.s;
        const color =
          style === "karaoke" ? (spoken ? "#FFE14D" : "#ffffff") : active ? "#FFE14D" : "#ffffff";
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              margin: `0 ${8 * u}px`,
              fontSize: (vertical ? 78 : 64) * u,
              fontWeight: 900,
              textTransform: "uppercase",
              color,
              transform: style === "bold-pop" && active ? "scale(1.15)" : "scale(1)",
              WebkitTextStroke: `${3 * u}px #000`,
              paintOrder: "stroke fill",
              textShadow: `0 ${5 * u}px ${12 * u}px rgba(0,0,0,.6)`,
            }}
          >
            {w.w}
          </span>
        );
      })}
    </div>
  );
};
