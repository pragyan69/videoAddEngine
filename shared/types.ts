// Single source of truth: the AI writes this, the timeline edits this, Remotion renders this.

export type TransitionType =
  | "none"
  | "fade"
  | "flash"
  | "slide-left"
  | "slide-up"
  | "zoom-in"
  | "whip"
  | "blur";

export type ZoomType = "punch-in" | "slow-push" | "zoom-out" | "shake";

export type TextStyle =
  | "hook"
  | "title"
  | "key-point"
  | "lower-third"
  | "emoji-pop"
  | "subscribe";

export type FilterType =
  | "none"
  | "cinematic"
  | "warm"
  | "cool"
  | "bw"
  | "vivid"
  | "vintage";

export type CaptionStyle = "bold-pop" | "clean" | "karaoke";
export type Aspect = "16:9" | "9:16" | "1:1";
export type Actor = "ai" | "user";

export interface Word {
  w: string;
  s: number; // seconds in source
  e: number;
}

export interface MediaAsset {
  id: string; // short id like "A1" (easy for the AI to reference)
  name: string;
  url: string; // original file, served by backend
  previewUrl?: string; // browser-friendly proxy if original codec can't play in browser
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  silences?: { s: number; e: number }[];
  words?: Word[];
  transcript?: string;
  analyzed?: boolean;
}

export interface Clip {
  id: string;
  assetId: string;
  srcIn: number;
  srcOut: number;
  transition: TransitionType; // transition INTO this clip
  transitionDuration: number; // seconds
  filter: FilterType;
  volume: number; // 0..2
  source: Actor;
  reason?: string; // why the AI made this decision
}

export interface ZoomEffect {
  id: string;
  type: ZoomType;
  start: number; // timeline seconds
  duration: number;
  intensity: number; // 1.05 .. 1.6
  source: Actor;
  reason?: string;
}

export interface TextOverlay {
  id: string;
  text: string;
  style: TextStyle;
  position: "top" | "center" | "bottom";
  start: number; // timeline seconds
  duration: number;
  source: Actor;
  reason?: string;
}

export interface HistoryEntry {
  id: string;
  at: number;
  actor: Actor;
  action: string;
}

export interface Brief {
  channelType: string;
  format: string;
  targetLength: string;
  pacing: string;
  effectsLevel: string;
  captions: string;
  textOverlays: string;
  colorLook: string;
  language: string;
  extra: string;
}

export interface Project {
  id: string;
  name: string;
  fps: number;
  aspect: Aspect;
  assets: MediaAsset[];
  clips: Clip[];
  zooms: ZoomEffect[];
  texts: TextOverlay[];
  captionsEnabled: boolean;
  captionStyle: CaptionStyle;
  brief?: Brief;
  history: HistoryEntry[];
  updatedAt: number;
}

export interface Job {
  id: string;
  status: "running" | "done" | "error";
  progress: number; // 0..1
  message: string;
  result?: any;
  error?: string;
}

export interface ServerConfig {
  aiProvider: "claude" | "sarvam" | "rules";
  transcription: "sarvam" | "none";
  model: string;
}
