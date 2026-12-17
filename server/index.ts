import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Brief, Job, MediaAsset, Project } from "../shared/types";
import { uid } from "../shared/timeline";
import { detectSilences, makeProxy, needsProxy, probe } from "./media";
import { transcribeSarvam } from "./transcribe";
import { aiPlan, applyPlan, getConfig } from "./ai";
import { renderProject } from "./render";

const PORT = Number(process.env.PORT || 3001);
const here = path.dirname(fileURLToPath(import.meta.url));
// Keep big video files OUT of OneDrive/Desktop sync by default.
const DATA = process.env.STORAGE_DIR || path.join(os.homedir(), "AIEditStudioData");
const DIRS = {
  uploads: path.join(DATA, "uploads"),
  proxies: path.join(DATA, "proxies"),
  projects: path.join(DATA, "projects"),
  exports: path.join(DATA, "exports"),
};
Object.values(DIRS).forEach((d) => fs.mkdirSync(d, { recursive: true }));

const app = express();
app.use(cors());
app.use(express.json({ limit: "50mb" }));
app.use("/media", express.static(DIRS.uploads));
app.use("/proxy", express.static(DIRS.proxies));
app.use("/exports", express.static(DIRS.exports));

// ---------- project store ----------
const projectFile = (id: string) => path.join(DIRS.projects, `${id.replace(/[^\w-]/g, "")}.json`);
async function loadProject(id: string): Promise<Project> {
  return JSON.parse(await fsp.readFile(projectFile(id), "utf8"));
}
async function saveProject(p: Project) {
  p.updatedAt = Date.now();
  await fsp.writeFile(projectFile(p.id), JSON.stringify(p));
  return p;
}
const fileOf = (a: MediaAsset) => path.join(DIRS.uploads, path.basename(a.url));
const log = (p: Project, actor: "ai" | "user", action: string) =>
  p.history.push({ id: uid("h"), at: Date.now(), actor, action });

// ---------- jobs ----------
const jobs = new Map<string, Job>();
function startJob(fn: (update: (progress: number, message: string) => void) => Promise<any>): Job {
  const job: Job = { id: uid("j"), status: "running", progress: 0, message: "Starting…" };
  jobs.set(job.id, job);
  const update = (progress: number, message: string) => Object.assign(job, { progress, message });
  fn(update)
    .then((result) => Object.assign(job, { status: "done", progress: 1, message: "Done", result }))
    .catch((e) => {
      console.error(e);
      Object.assign(job, { status: "error", error: String(e?.message ?? e) });
    });
  return job;
}

// ---------- routes ----------
app.get("/api/config", (_req, res) => res.json(getConfig()));

app.get("/api/projects", async (_req, res) => {
  const files = (await fsp.readdir(DIRS.projects)).filter((f) => f.endsWith(".json"));
  const list = await Promise.all(
    files.map(async (f) => {
      const p: Project = JSON.parse(await fsp.readFile(path.join(DIRS.projects, f), "utf8"));
      return { id: p.id, name: p.name, updatedAt: p.updatedAt, assets: p.assets.length, clips: p.clips.length };
    }),
  );
  res.json(list.sort((a, b) => b.updatedAt - a.updatedAt));
});

app.post("/api/projects", async (req, res) => {
  const p: Project = {
    id: uid("p"),
    name: req.body?.name || "Untitled project",
    fps: 30,
    aspect: "16:9",
    assets: [],
    clips: [],
    zooms: [],
    texts: [],
    captionsEnabled: false,
    captionStyle: "bold-pop",
    history: [],
    updatedAt: Date.now(),
  };
  res.json(await saveProject(p));
});

app.get("/api/projects/:id", async (req, res) => {
  try {
    res.json(await loadProject(req.params.id));
  } catch {
    res.status(404).json({ error: "not found" });
  }
});

app.put("/api/projects/:id", async (req, res) => {
  const p = req.body as Project;
  if (p.id !== req.params.id) return res.status(400).json({ error: "id mismatch" });
  res.json(await saveProject(p));
});

const upload = multer({
  storage: multer.diskStorage({
    destination: DIRS.uploads,
    filename: (_req, file, cb) => cb(null, uid("m") + path.extname(file.originalname).toLowerCase()),
  }),
});

app.post("/api/projects/:id/upload", upload.array("files"), async (req, res) => {
  try {
    const p = await loadProject(String(req.params.id));
    const files =(req.files as Express.Multer.File[]) ?? [];
    const needProxy: MediaAsset[] = [];
    for (const f of files) {
      const info = await probe(f.path);
      const asset: MediaAsset = {
        id: `A${p.assets.length + 1}`,
        name: f.originalname,
        url: `/media/${f.filename}`,
        duration: info.duration,
        width: info.width,
        height: info.height,
        fps: info.fps,
        hasAudio: info.hasAudio,
      };
      p.assets.push(asset);
      if (needsProxy(info)) needProxy.push(asset);
      log(p, "user", `Imported ${f.originalname} (${Math.round(info.duration)}s)`);
    }
    await saveProject(p);
    let jobId: string | undefined;
    if (needProxy.length) {
      jobId = startJob(async (update) => {
        for (const [i, a] of needProxy.entries()) {
          const out = path.join(DIRS.proxies, path.basename(a.url).replace(/\.\w+$/, ".mp4"));
          await makeProxy(fileOf(a), out, (sec) =>
            update((i + Math.min(1, sec / a.duration)) / needProxy.length, `Making preview copy of ${a.name}`),
          );
          const fresh = await loadProject(p.id);
          const fa = fresh.assets.find((x) => x.id === a.id);
          if (fa) fa.previewUrl = `/proxy/${path.basename(out)}`;
          await saveProject(fresh);
        }
      }).id;
    }
    res.json({ project: p, jobId });
  } catch (e: any) {
    res.status(500).json({ error: String(e?.message ?? e) });
  }
});

const LANG: Record<string, string> = { english: "en-IN", hindi: "hi-IN", tamil: "ta-IN", telugu: "te-IN", marathi: "mr-IN", bengali: "bn-IN", kannada: "kn-IN", malayalam: "ml-IN", gujarati: "gu-IN", punjabi: "pa-IN" };

app.post("/api/projects/:id/autoedit", async (req, res) => {
  const brief = req.body?.brief as Brief | undefined;
  const job = startJob(async (update) => {
    let p = await loadProject(req.params.id);
    if (brief) p.brief = brief;
    if (!p.assets.length) throw new Error("Upload some footage first.");
    const cfg = getConfig();
    const lang = LANG[(p.brief?.language || "").toLowerCase()];

    // 1. Analyze footage
    for (const [i, a] of p.assets.entries()) {
      if (a.analyzed) continue;
      const frac = (x: number) => (0.6 * (i + x)) / p.assets.length;
      update(frac(0), `Listening to ${a.name}: finding silences…`);
      a.silences = a.hasAudio ? await detectSilences(fileOf(a)) : [];
      if (cfg.transcription === "sarvam" && a.hasAudio) {
        const t = await transcribeSarvam(fileOf(a), lang, (d, n) =>
          update(frac(0.2 + 0.8 * (d / n)), `Transcribing ${a.name} (${d}/${n})`),
        );
        a.words = t.words;
        a.transcript = t.transcript;
      }
      a.analyzed = true;
      await saveProject(p);
    }

    // 2. AI edit plan
    update(0.65, cfg.aiProvider === "rules" ? "Applying smart edit rules…" : `AI (${cfg.model}) is editing your video…`);
    const plan = await aiPlan(p);
    update(0.95, "Building timeline…");
    p = applyPlan(p, plan);
    log(p, "ai", `AI edit: ${p.clips.length} clips, ${p.zooms.length} zooms, ${p.texts.length} text overlays${plan.summary ? " — " + plan.summary : ""}`);
    return saveProject(p);
  });
  res.json({ jobId: job.id });
});

app.post("/api/projects/:id/chat", async (req, res) => {
  const { message, project } = req.body as { message: string; project: Project };
  const job = startJob(async (update) => {
    update(0.2, "AI is revising your edit…");
    const plan = await aiPlan(project, message);
    const p = applyPlan(project, plan);
    log(p, "ai", `Revision: "${message}"${plan.summary ? " — " + plan.summary : ""}`);
    return saveProject(p);
  });
  res.json({ jobId: job.id });
});

app.post("/api/projects/:id/export", async (req, res) => {
  const { project, resolution } = req.body as { project: Project; resolution: string };
  const job = startJob(async (update) => {
    const name = `${project.name.replace(/[^\w-]+/g, "_").slice(0, 40)}_${resolution}_${Date.now()}.mp4`;
    await renderProject(project, resolution, `http://localhost:${PORT}`, path.join(DIRS.exports, name), update);
    return { url: `/exports/${name}` };
  });
  res.json({ jobId: job.id });
});

app.get("/api/jobs/:id", (req, res) => {
  const j = jobs.get(req.params.id);
  j ? res.json(j) : res.status(404).json({ error: "no such job" });
});

// Serve the built web app in production (npm run build && npm start)
const dist = path.join(here, "../dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/(api|media|proxy|exports)).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

app.listen(PORT, () => {
  const c = getConfig();
  console.log(`\n  AI Edit Studio server → http://localhost:${PORT}`);
  console.log(`  AI editor: ${c.aiProvider} (${c.model}) | transcription: ${c.transcription}`);
  console.log(`  Media storage: ${DATA}\n`);
});
