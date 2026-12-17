import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import type { Project } from "../shared/types";
import { dimensions } from "../shared/timeline";

const here = path.dirname(fileURLToPath(import.meta.url));
let serveUrlPromise: Promise<string> | null = null;

function getServeUrl() {
  // Bundle the Remotion composition once per server run.
  serveUrlPromise ??= bundle({ entryPoint: path.join(here, "../src/remotion/index.ts") });
  return serveUrlPromise;
}

export const RESOLUTIONS: Record<string, number> = { "720p": 720, "1080p": 1080, "1440p": 1440, "4K": 2160 };

export async function renderProject(
  project: Project,
  resolution: string,
  baseUrl: string,
  outFile: string,
  onProgress: (p: number, msg: string) => void,
) {
  onProgress(0.01, "Preparing renderer (first export takes longer)…");
  const serveUrl = await getServeUrl();
  // Renderer needs absolute URLs to the media files.
  const abs = {
    ...project,
    assets: project.assets.map((a) => ({ ...a, url: a.url.startsWith("http") ? a.url : baseUrl + a.url })),
  };
  const { width, height } = dimensions(project.aspect, RESOLUTIONS[resolution] ?? 1080);
  const inputProps = { project: abs, preview: false, outWidth: width, outHeight: height };
  const composition = await selectComposition({ serveUrl, id: "Main", inputProps });
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    outputLocation: outFile,
    inputProps,
    crf: resolution === "4K" ? 18 : 20,
    onProgress: ({ progress }) => onProgress(0.05 + progress * 0.95, `Rendering ${Math.round(progress * 100)}%`),
  });
}
