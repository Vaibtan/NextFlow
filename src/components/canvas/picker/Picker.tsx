"use client";

import { useEffect, useMemo, useState } from "react";
import { useReactFlow } from "@xyflow/react";
import { Search, X, Clock } from "lucide-react";
import { useCanvasStore } from "@/lib/store/canvas-store";
import {
  NODE_REGISTRY,
  PICKER_CATEGORIES,
  findEntry,
  type PickerCategory,
  type PickerEntry,
} from "@/lib/node-registry";
import { NodeTile } from "./NodeTile";
import { cn } from "@/lib/cn";

export function Picker() {
  const open = useCanvasStore((s) => s.pickerOpen);
  const close = useCanvasStore((s) => s.closePicker);
  const addNode = useCanvasStore((s) => s.addNode);
  const pushRecent = useCanvasStore((s) => s.pushRecent);
  const recent = useCanvasStore((s) => s.recentNodeTypeIds);

  const { screenToFlowPosition } = useReactFlow();
  const [activeCategory, setActiveCategory] = useState<PickerCategory>("Image");
  const [search, setSearch] = useState("");

  // Reset filters when picker re-opens
  useEffect(() => {
    if (open) {
      setActiveCategory(recent.length > 0 ? "Recent" : "Image");
      setSearch("");
    }
  }, [open, recent.length]);

  // Esc to close
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  const visibleEntries = useMemo<PickerEntry[]>(() => {
    const q = search.trim().toLowerCase();

    let pool: PickerEntry[];
    if (activeCategory === "Recent") {
      pool = recent
        .map((id) => findEntry(id))
        .filter((e): e is PickerEntry => Boolean(e));
    } else {
      pool = NODE_REGISTRY.filter((e) => e.category === activeCategory);
    }

    if (!q) return pool;
    return pool.filter(
      (e) =>
        e.label.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q),
    );
  }, [activeCategory, recent, search]);

  if (!open) return null;

  const handlePick = (entry: PickerEntry) => {
    if (entry.status !== "available" || !entry.create) return;
    // Place near viewport center so the user immediately sees the node.
    const center = screenToFlowPosition({
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
    });
    // Small jitter so successive insertions don't perfectly stack.
    const jitter = () => Math.round((Math.random() - 0.5) * 60);
    const node = entry.create({
      x: center.x + jitter(),
      y: center.y + jitter(),
    });
    addNode(node);
    pushRecent(entry.id);
    close();
  };

  return (
    <>
      {/* Backdrop */}
      <button
        aria-label="Close node picker"
        onClick={close}
        className="absolute inset-0 z-30 cursor-default bg-transparent"
      />

      {/* Popover */}
      <div
        role="dialog"
        aria-label="Add node"
        className="absolute bottom-24 left-1/2 z-40 w-[440px] max-w-[92vw] -translate-x-1/2 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-neutral-200 px-3 py-2">
          <Search className="h-3.5 w-3.5 text-neutral-400" />
          <input
            autoFocus
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search nodes…"
            className="flex-1 bg-transparent text-[12.5px] focus:outline-none"
          />
          <button
            type="button"
            onClick={close}
            aria-label="Close picker"
            className="flex h-6 w-6 items-center justify-center rounded text-neutral-500 hover:bg-neutral-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1 border-b border-neutral-200 px-3 py-1.5">
          {PICKER_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={cn(
                "inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[11.5px] font-medium transition-colors",
                activeCategory === cat
                  ? "bg-neutral-900 text-white"
                  : "text-neutral-600 hover:bg-neutral-100",
              )}
            >
              {cat === "Recent" && <Clock className="h-3 w-3" />}
              {cat}
            </button>
          ))}
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2">
          {visibleEntries.length === 0 ? (
            <div className="py-10 text-center text-[12px] text-neutral-400">
              {activeCategory === "Recent"
                ? "No recent nodes yet — add some from the other tabs."
                : "No matches."}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {visibleEntries.map((entry) => (
                <NodeTile
                  key={entry.id}
                  label={entry.label}
                  description={entry.description}
                  icon={entry.icon}
                  status={entry.status}
                  onPick={() => handlePick(entry)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
