import type { Brief, Job, Project, ServerConfig } from "../../shared/types";

async function j<T>(r: Response): Promise<T> {
  if (!r.ok) throw new Error((await r.text()) || r.statusText);
  return r.json();
}
const post = <T,>(u: string, body?: unknown) =>
  fetch(u, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) }).then(j<T>);

export const api = {
  config: () => fetch("/api/config").then(j<ServerConfig>),
  listProjects: () => fetch("/api/projects").then(j<{ id: string; name: string; updatedAt: number; assets: number; clips: number }[]>),
  createProject: (name: string) => post<Project>("/api/projects", { name }),
  getProject: (id: string) => fetch(`/api/projects/${id}`).then(j<Project>),
  saveProject: (p: Project) =>
    fetch(`/api/projects/${p.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) }).then(j<Project>),
  autoEdit: (id: string, brief: Brief) => post<{ jobId: string }>(`/api/projects/${id}/autoedit`, { brief }),
  chat: (p: Project, message: string) => post<{ jobId: string }>(`/api/projects/${p.id}/chat`, { project: p, message }),
  exportVideo: (p: Project, resolution: string) => post<{ jobId: string }>(`/api/projects/${p.id}/export`, { project: p, resolution }),

  upload(id: string, files: File[], onProgress: (f: number) => void): Promise<{ project: Project; jobId?: string }> {
    return new Promise((resolve, reject) => {
      const fd = new FormData();
      files.forEach((f) => fd.append("files", f));
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `/api/projects/${id}/upload`);
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      xhr.onload = () => (xhr.status < 300 ? resolve(JSON.parse(xhr.responseText)) : reject(new Error(xhr.responseText)));
      xhr.onerror = () => reject(new Error("Upload failed"));
      xhr.send(fd);
    });
  },

  async waitJob<T = any>(jobId: string, onUpdate: (j: Job) => void): Promise<T> {
    for (;;) {
      const job = await fetch(`/api/jobs/${jobId}`).then(j<Job>);
      onUpdate(job);
      if (job.status === "done") return job.result as T;
      if (job.status === "error") throw new Error(job.error || "Job failed");
      await new Promise((r) => setTimeout(r, 800));
    }
  },
};
