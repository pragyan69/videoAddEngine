import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import ffprobe from "ffprobe-static";

const FFMPEG = ffmpegPath as unknown as string;
const FFPROBE = ffprobe.path;

function run(bin: string, args: string[], onStderr?: (line: string) => void): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => (stdout += d.toString()));
    p.stderr.on("data", (d) => {
      const s = d.toString();
      stderr += s;
      onStderr?.(s);
    });
    p.on("error", reject);
    p.on("close", (code) =>
      code === 0 ? resolve({ stdout, stderr }) : reject(new Error(`${bin} exited ${code}: ${stderr.slice(-600)}`)),
    );
  });
}

export interface ProbeResult {
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  videoCodec: string;
  container: string;
}

export async function probe(file: string): Promise<ProbeResult> {
  const { stdout } = await run(FFPROBE, ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]);
  const j = JSON.parse(stdout);
  const v = j.streams.find((s: any) => s.codec_type === "video");
  const a = j.streams.find((s: any) => s.codec_type === "audio");
  const [n, d] = String(v?.avg_frame_rate || v?.r_frame_rate || "30/1").split("/").map(Number);
  let width = v?.width ?? 1920;
  let height = v?.height ?? 1080;
  const rotation = Math.abs(Number(v?.tags?.rotate ?? v?.side_data_list?.[0]?.rotation ?? 0));
  if (rotation === 90 || rotation === 270) [width, height] = [height, width];
  return {
    duration: Number(j.format?.duration ?? v?.duration ?? 0),
    width,
    height,
    fps: d ? Math.round((n / d) * 100) / 100 : 30,
    hasAudio: !!a,
    videoCodec: v?.codec_name ?? "unknown",
    container: String(j.format?.format_name ?? ""),
  };
}

/** Browsers play h264/vp8/vp9/av1 in mp4/webm. Anything else (ProRes, HEVC .mov, etc.) needs a proxy for preview. */
export function needsProxy(p: ProbeResult): boolean {
  const okCodec = ["h264", "vp8", "vp9", "av1"].includes(p.videoCodec);
  const okContainer = /mp4|mov|webm|matroska/.test(p.container);
  return !(okCodec && okContainer);
}

export async function makeProxy(input: string, output: string, onProgress?: (sec: number) => void) {
  await run(
    FFMPEG,
    ["-y", "-i", input, "-vf", "scale=-2:720", "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", output],
    (s) => {
      const m = /time=(\d+):(\d+):([\d.]+)/.exec(s);
      if (m && onProgress) onProgress(+m[1] * 3600 + +m[2] * 60 + +m[3]);
    },
  );
}

/** Returns silent ranges in seconds. */
export async function detectSilences(file: string, noiseDb = -35, minDur = 0.5): Promise<{ s: number; e: number }[]> {
  const { stderr } = await run(FFMPEG, ["-hide_banner", "-i", file, "-vn", "-af", `silencedetect=noise=${noiseDb}dB:d=${minDur}`, "-f", "null", "-"]);
  const out: { s: number; e: number }[] = [];
  let start: number | null = null;
  for (const line of stderr.split(/\r?\n/)) {
    const ms = /silence_start: (-?[\d.]+)/.exec(line);
    if (ms) start = Math.max(0, Number(ms[1]));
    const me = /silence_end: ([\d.]+)/.exec(line);
    if (me && start !== null) {
      out.push({ s: start, e: Number(me[1]) });
      start = null;
    }
  }
  if (start !== null) out.push({ s: start, e: Number.MAX_SAFE_INTEGER });
  return out;
}

/** Split audio into 16kHz mono WAV chunks (for APIs with per-request duration limits). */
export async function extractAudioChunks(file: string, outDir: string, chunkSec: number): Promise<string[]> {
  const pattern = `${outDir}/chunk_%04d.wav`;
  await run(FFMPEG, ["-y", "-i", file, "-vn", "-ac", "1", "-ar", "16000", "-f", "segment", "-segment_time", String(chunkSec), "-c:a", "pcm_s16le", pattern]);
  const fs = await import("node:fs/promises");
  const files = (await fs.readdir(outDir)).filter((f) => f.startsWith("chunk_")).sort();
  return files.map((f) => `${outDir}/${f}`);
}
