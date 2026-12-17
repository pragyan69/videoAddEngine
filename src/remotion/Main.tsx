import React, { useMemo } from "react";
import { AbsoluteFill, OffthreadVideo, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import type { Clip, MediaAsset, Project } from "../../shared/types";
import { buildCaptions, clipLen, clipStarts } from "../../shared/timeline";
import { CaptionLayer, FILTER_CSS, TextLayer, transitionStyle, zoomTransform } from "./fx";

export interface MainProps {
  project: Project;
  preview?: boolean; // use browser-friendly proxy files
  outWidth?: number;
  outHeight?: number;
  [key: string]: unknown;
}

const ClipView: React.FC<{ clip: Clip; asset: MediaAsset | undefined; preview: boolean }> = ({
  clip,
  asset,
  preview,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!asset) return <AbsoluteFill style={{ background: "#300" }} />;
  const src = preview && asset.previewUrl ? asset.previewUrl : asset.url;
  const tr = transitionStyle(clip.transition, frame, Math.round(clip.transitionDuration * fps));
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <AbsoluteFill style={{ ...tr.style, filter: [FILTER_CSS[clip.filter], tr.style.filter].filter((f) => f && f !== "none").join(" ") || undefined }}>
        <OffthreadVideo
          src={src}
          trimBefore={Math.round(clip.srcIn * fps)}
          durationInFrames={Math.max(1, Math.round((clip.srcOut - clip.srcIn) * fps))}
          volume={clip.volume}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </AbsoluteFill>
      {tr.flash > 0 && <AbsoluteFill style={{ background: "#fff", opacity: tr.flash }} />}
    </AbsoluteFill>
  );
};

export const Main: React.FC<MainProps> = ({ project, preview = false }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  const unit = Math.min(width, height) / 1080;
  const assets = useMemo(() => new Map(project.assets.map((a) => [a.id, a])), [project.assets]);
  const starts = useMemo(() => clipStarts(project.clips), [project.clips]);
  const captions = useMemo(
    () => (project.captionsEnabled ? buildCaptions(project) : []),
    [project.captionsEnabled, project.clips, project.assets],
  );

  return (
    <AbsoluteFill style={{ background: "#000", overflow: "hidden" }}>
      {/* Camera layer: zooms / shakes apply to the whole video track */}
      <AbsoluteFill style={{ transform: zoomTransform(project.zooms, t, unit) }}>
        {project.clips.map((c, i) => {
          const from = Math.round(starts[i] * fps);
          const to = Math.round((starts[i] + clipLen(c)) * fps);
          if (to - from < 1) return null;
          return (
            <Sequence key={c.id} from={from} durationInFrames={to - from} premountFor={fps}>
              <ClipView clip={c} asset={assets.get(c.assetId)} preview={preview} />
            </Sequence>
          );
        })}
      </AbsoluteFill>

      {project.captionsEnabled && <CaptionLayer chunks={captions} style={project.captionStyle} t={t} />}

      {project.texts.map((tx) => {
        const from = Math.round(tx.start * fps);
        const dur = Math.max(1, Math.round(tx.duration * fps));
        return (
          <Sequence key={tx.id} from={from} durationInFrames={dur}>
            <TextLayer item={tx} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
