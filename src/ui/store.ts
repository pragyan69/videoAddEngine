import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Actor, Project } from "../../shared/types";
import { uid } from "../../shared/timeline";
import { api } from "./api";

// ---- Playhead time lives outside React state so 30fps updates don't re-render the whole editor ----
let _time = 0;
const listeners = new Set<() => void>();
export const timeStore = {
  get: () => _time,
  set: (t: number) => {
    _time = t;
    listeners.forEach((l) => l());
  },
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};
export const useTime = () => useSyncExternalStore(timeStore.subscribe, timeStore.get);

export type Selection = { kind: "clip" | "zoom" | "text"; id: string } | null;

const MAX_UNDO = 100;

/** Project state with undo/redo, edit history log, live (drag) transactions and autosave. */
export function useProject(initial: Project) {
  const [project, setProject] = useState(initial);
  const past = useRef<Project[]>([]);
  const future = useRef<Project[]>([]);
  const txn = useRef<Project | null>(null);
  const [, force] = useState(0);

  // autosave
  useEffect(() => {
    const h = setTimeout(() => api.saveProject(project).catch(console.error), 800);
    return () => clearTimeout(h);
  }, [project]);

  const withLog = (p: Project, label: string, actor: Actor): Project => ({
    ...p,
    history: [...p.history, { id: uid("h"), at: Date.now(), actor, action: label }],
  });

  const commit = useCallback((fn: (p: Project) => Project, label: string, actor: Actor = "user") => {
    setProject((prev) => {
      past.current = [...past.current.slice(-MAX_UNDO), prev];
      future.current = [];
      return withLog(fn(prev), label, actor);
    });
  }, []);

  /** Replace whole project (e.g. after an AI job) — still undoable. */
  const replace = useCallback((next: Project) => {
    setProject((prev) => {
      past.current = [...past.current.slice(-MAX_UNDO), prev];
      future.current = [];
      return next;
    });
  }, []);

  /** Live updates while dragging; call begin() first and end(label) on release (one undo step). */
  const begin = useCallback(() => {
    setProject((prev) => {
      txn.current = prev;
      return prev;
    });
  }, []);
  const live = useCallback((fn: (p: Project) => Project) => setProject((prev) => fn(prev)), []);
  const end = useCallback((label: string) => {
    setProject((prev) => {
      const before = txn.current;
      txn.current = null;
      if (!before || before === prev) return prev;
      past.current = [...past.current.slice(-MAX_UNDO), before];
      future.current = [];
      return withLog(prev, label, "user");
    });
  }, []);

  const undo = useCallback(() => {
    setProject((prev) => {
      const p = past.current.pop();
      if (!p) return prev;
      future.current.push(prev);
      return p;
    });
    force((x) => x + 1);
  }, []);
  const redo = useCallback(() => {
    setProject((prev) => {
      const n = future.current.pop();
      if (!n) return prev;
      past.current.push(prev);
      return n;
    });
    force((x) => x + 1);
  }, []);

  return {
    project,
    commit,
    replace,
    begin,
    live,
    end,
    undo,
    redo,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
  };
}
export type ProjectStore = ReturnType<typeof useProject>;
