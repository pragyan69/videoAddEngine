import React, { useState } from "react";
import { FILTER_CSS } from "../remotion/fx";
import { CATALOG, type FxItem } from "./catalog";

/** DaVinci-style Effects Library: every effect has a live animated preview. Click = apply at playhead / selected clip, or drag onto the timeline. */
export function EffectsLibrary({ onApply }: { onApply: (fx: FxItem) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <div className="fxlib">
      <input className="search" placeholder="Search effects…" value={q} onChange={(e) => setQ(e.target.value)} />
      {CATALOG.map((cat) => {
        const items = cat.items.filter((i) => i.label.toLowerCase().includes(q.toLowerCase()));
        if (!items.length) return null;
        const collapsed = open[cat.category] === false;
        return (
          <div key={cat.category} className="fxcat">
            <div className="fxcat-h" onClick={() => setOpen({ ...open, [cat.category]: collapsed })}>
              {collapsed ? "▸" : "▾"} {cat.category} <small>{items.length}</small>
            </div>
            {!collapsed && (
              <div className="fxgrid">
                {items.map((fx) => (
                  <div
                    key={fx.kind + fx.type}
                    className="fxtile"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("application/x-fx", JSON.stringify(fx))}
                    onClick={() => onApply(fx)}
                    title={`Click to apply at playhead, or drag onto the timeline`}
                  >
                    <Preview fx={fx} />
                    <span>{fx.label}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Preview({ fx }: { fx: FxItem }) {
  const scene = (
    <div className="scene" style={fx.kind === "filter" ? { filter: FILTER_CSS[fx.type] } : undefined}>
      <div className="sun" />
      <div className="person" />
    </div>
  );
  if (fx.kind === "transition")
    return (
      <div className="pv">
        <div className="scene alt" />
        <div className={`pv-anim tr-${fx.type}`}>{scene}</div>
        {fx.type === "flash" && <div className="pv-flash" />}
      </div>
    );
  if (fx.kind === "zoom")
    return (
      <div className="pv">
        <div className={`pv-anim zm-${fx.type}`}>{scene}</div>
      </div>
    );
  if (fx.kind === "text")
    return (
      <div className="pv">
        {scene}
        <div className={`pv-text tx-${fx.type}`}>{fx.type === "emoji-pop" ? "🔥" : fx.type === "subscribe" ? "🔔 SUB" : fx.type === "lower-third" ? "Name" : "TEXT"}</div>
      </div>
    );
  return <div className="pv">{scene}</div>;
}
