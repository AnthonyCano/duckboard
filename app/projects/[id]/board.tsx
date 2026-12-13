"use client";

import { useTransition } from "react";
import { deleteTask, updateTask } from "@/app/actions";
import type { Status } from "@/lib/db";

export type Task = { id: number; title: string; status: Status; assignee_id: number | null; due_date: string | null };

const COLUMNS: [Status, string][] = [["todo", "To do"], ["doing", "Doing"], ["review", "Review"], ["done", "Done"]];

export function Board({ tasks, members, canDelete }: {
  tasks: Task[];
  members: { id: number; email: string }[];
  canDelete: boolean;
}) {
  const [pending, start] = useTransition();
  const today = new Date().toISOString().slice(0, 10);
  const move = (id: number, status: Status) => start(() => updateTask(id, { status }));

  return (
    <div className={`grid gap-3 md:grid-cols-4 ${pending ? "opacity-60" : ""}`}>
      {COLUMNS.map(([status, label]) => {
        const col = tasks.filter((t) => t.status === status);
        return (
          <section
            key={status}
            aria-label={label}
            className="min-h-40 rounded-lg bg-card p-2"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => move(Number(e.dataTransfer.getData("text/plain")), status)}
          >
            <h3 className="mb-2 px-1 text-sm font-medium text-muted">{label} · {col.length}</h3>
            <ul className="space-y-2">
              {col.map((t) => (
                <li
                  key={t.id}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData("text/plain", String(t.id))}
                  className="cursor-grab rounded border border-border bg-background p-2 text-sm"
                >
                  <div className="mb-2">{t.title}</div>
                  {t.due_date && (
                    <div className={`mb-2 text-xs ${t.status !== "done" && t.due_date < today ? "text-red-500" : "text-muted"}`}>
                      due {t.due_date}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1">
                    {/* Selects keep the board usable without drag-and-drop (keyboard, phones). */}
                    <select
                      aria-label="Status"
                      value={t.status}
                      onChange={(e) => move(t.id, e.target.value as Status)}
                      className="text-xs"
                    >
                      {COLUMNS.map(([s, l]) => <option key={s} value={s}>{l}</option>)}
                    </select>
                    <select
                      aria-label="Assignee"
                      value={t.assignee_id ?? ""}
                      onChange={(e) => start(() => updateTask(t.id, { assignee_id: Number(e.target.value) || null }))}
                      className="text-xs"
                    >
                      <option value="">Unassigned</option>
                      {members.map((m) => <option key={m.id} value={m.id}>{m.email.split("@")[0]}</option>)}
                    </select>
                    {canDelete && (
                      <button
                        className="text-xs text-muted"
                        aria-label={`Delete ${t.title}`}
                        onClick={() => confirm(`Delete "${t.title}"?`) && start(() => deleteTask(t.id))}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
