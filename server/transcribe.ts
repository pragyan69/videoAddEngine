import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import type { Word } from "../shared/types";
import { extractAudioChunks } from "./media";

const CHUNK_SEC = 28; // Sarvam REST speech-to-text accepts up to 30s per request
const CONCURRENCY = 4;

/** Transcribe a whole video with Sarvam (saaras:v4) by chunking audio. Returns word-level timestamps. */
export async function transcribeSarvam(
  file: string,
  languageCode: string | undefined,
  onProgress: (done: number, total: number) => void,
): Promise<{ words: Word[]; transcript: string }> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new Error("SARVAM_API_KEY not set");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "stt-"));
  try {
    const chunks = await extractAudioChunks(file, dir, CHUNK_SEC);
    const results: { words: Word[]; text: string }[] = new Array(chunks.length);
    let done = 0;
    let next = 0;
    const worker = async () => {
      while (next < chunks.length) {
        const i = next++;
        results[i] = await transcribeChunk(chunks[i], i * CHUNK_SEC, key, languageCode);
        onProgress(++done, chunks.length);
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, worker));
    return {
      words: results.flatMap((r) => r.words),
      transcript: results.map((r) => r.text).join(" ").trim(),
    };
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

async function transcribeChunk(
  file: string,
  offset: number,
  key: string,
  languageCode?: string,
  attempt = 0,
): Promise<{ words: Word[]; text: string }> {
  const buf = await fs.readFile(file);
  const form = new FormData();
  form.append("file", new Blob([buf], { type: "audio/wav" }), path.basename(file));
  form.append("model", process.env.SARVAM_STT_MODEL || "saaras:v4");
  form.append("mode", "transcribe");
  form.append("timestamp_granularity", "word");
  if (languageCode) form.append("language_code", languageCode);

  const res = await fetch("https://api.sarvam.ai/speech-to-text", {
    method: "POST",
    headers: { "api-subscription-key": key },
    body: form,
  });
  if (!res.ok) {
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      return transcribeChunk(file, offset, key, languageCode, attempt + 1);
    }
    throw new Error(`Sarvam STT ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const j: any = await res.json();
  const text: string = j.transcript ?? "";
  let words: Word[] = [];
  if (Array.isArray(j.words) && j.words.length) {
    words = j.words.map((w: any) => ({ w: String(w.text ?? w.word ?? ""), s: offset + Number(w.start), e: offset + Number(w.end) }));
  } else if (text) {
    // No word timings returned: spread words evenly across the chunk as a fallback.
    const parts = text.split(/\s+/).filter(Boolean);
    const span = CHUNK_SEC / Math.max(1, parts.length);
    words = parts.map((w, i) => ({ w, s: offset + i * span, e: offset + (i + 1) * span }));
  }
  return { words: words.filter((w) => w.w), text };
}
