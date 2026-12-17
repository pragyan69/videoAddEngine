import type { FilterType, TextStyle, TransitionType, ZoomType } from "../../shared/types";

export type FxItem =
  | { kind: "transition"; type: TransitionType; label: string }
  | { kind: "zoom"; type: ZoomType; label: string }
  | { kind: "text"; type: TextStyle; label: string; defaultText: string }
  | { kind: "filter"; type: FilterType; label: string };

export const CATALOG: { category: string; items: FxItem[] }[] = [
  {
    category: "Transitions",
    items: [
      { kind: "transition", type: "fade", label: "Fade" },
      { kind: "transition", type: "flash", label: "Flash" },
      { kind: "transition", type: "slide-left", label: "Slide Left" },
      { kind: "transition", type: "slide-up", label: "Slide Up" },
      { kind: "transition", type: "zoom-in", label: "Zoom In" },
      { kind: "transition", type: "whip", label: "Whip Pan" },
      { kind: "transition", type: "blur", label: "Blur" },
      { kind: "transition", type: "none", label: "Hard Cut" },
    ],
  },
  {
    category: "Zoom & Motion",
    items: [
      { kind: "zoom", type: "punch-in", label: "Punch In" },
      { kind: "zoom", type: "slow-push", label: "Slow Push" },
      { kind: "zoom", type: "zoom-out", label: "Zoom Out" },
      { kind: "zoom", type: "shake", label: "Camera Shake" },
    ],
  },
  {
    category: "Titles & Text",
    items: [
      { kind: "text", type: "hook", label: "Hook", defaultText: "YOU WON'T BELIEVE THIS" },
      { kind: "text", type: "title", label: "Title", defaultText: "Chapter 1" },
      { kind: "text", type: "key-point", label: "Key Point", defaultText: "Key point here" },
      { kind: "text", type: "lower-third", label: "Lower Third", defaultText: "Your Name • Creator" },
      { kind: "text", type: "emoji-pop", label: "Emoji Pop", defaultText: "🔥" },
      { kind: "text", type: "subscribe", label: "Subscribe", defaultText: "SUBSCRIBE" },
    ],
  },
  {
    category: "Color Looks",
    items: [
      { kind: "filter", type: "cinematic", label: "Cinematic" },
      { kind: "filter", type: "warm", label: "Warm" },
      { kind: "filter", type: "cool", label: "Cool" },
      { kind: "filter", type: "vivid", label: "Vivid" },
      { kind: "filter", type: "vintage", label: "Vintage" },
      { kind: "filter", type: "bw", label: "B&W" },
      { kind: "filter", type: "none", label: "Natural" },
    ],
  },
];
