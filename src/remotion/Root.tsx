import React from "react";
import { Composition } from "remotion";
import { Main, type MainProps } from "./Main";
import { dimensions, totalDuration } from "../../shared/timeline";

const emptyProject: MainProps["project"] = {
  id: "empty",
  name: "Empty",
  fps: 30,
  aspect: "16:9",
  assets: [],
  clips: [],
  zooms: [],
  texts: [],
  captionsEnabled: false,
  captionStyle: "bold-pop",
  history: [],
  updatedAt: 0,
};

export const RemotionRoot: React.FC = () => (
  <Composition
    id="Main"
    component={Main}
    fps={30}
    width={1920}
    height={1080}
    durationInFrames={30}
    defaultProps={{ project: emptyProject } as MainProps}
    calculateMetadata={({ props }) => {
      const p = props.project;
      const d = dimensions(p.aspect);
      return {
        fps: p.fps,
        durationInFrames: Math.max(1, Math.round(totalDuration(p) * p.fps)),
        width: props.outWidth ?? d.width,
        height: props.outHeight ?? d.height,
      };
    }}
  />
);
