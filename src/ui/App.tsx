import React, { useEffect, useState } from "react";
import type { Project, ServerConfig } from "../../shared/types";
import { api } from "./api";
import { Editor } from "./Editor";

export function App() {
  const [config, setConfig] = useState<ServerConfig | null>(null);
  const [list, setList] = useState<Awaited<ReturnType<typeof api.listProjects>>>([]);
  const [open, setOpen] = useState<Project | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const refresh = () => api.listProjects().then(setList).catch((e) => setErr(String(e)));
  useEffect(() => {
    api.config().then(setConfig).catch(() => setErr("Can't reach the server. Is `npm run dev` running?"));
    refresh();
    const id = new URLSearchParams(location.search).get("project");
    if (id) api.getProject(id).then(setOpen).catch(() => history.replaceState(null, "", "/"));
  }, []);
  useEffect(() => {
    history.replaceState(null, "", open ? `/?project=${open.id}` : "/");
  }, [open?.id]);

  if (open) return <Editor key={open.id} initial={open} config={config} onExit={() => { setOpen(null); refresh(); }} />;

  return (
    <div className="home">
      <div className="home-inner">
        <h1>◆ AI Edit Studio</h1>
        <p className="tag">Drop in your raw footage. AI edits it like a pro. Then you take full control on a real timeline.</p>
        {err && <div className="toast error static">{err}</div>}
        <button
          className="btn primary big"
          onClick={async () => setOpen(await api.createProject("Untitled project"))}
        >
          + New Project
        </button>
        {config && (
          <p className="engine-note">
            AI editor: <b>{config.aiProvider}</b> ({config.model}) · Transcription: <b>{config.transcription}</b>
          </p>
        )}
        <h3>Recent projects</h3>
        <div className="proj-list">
          {list.length === 0 && <div className="hint">No projects yet.</div>}
          {list.map((p) => (
            <button key={p.id} className="proj" onClick={async () => setOpen(await api.getProject(p.id))}>
              <b>{p.name}</b>
              <small>{p.assets} media · {p.clips} clips · {new Date(p.updatedAt).toLocaleString()}</small>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
