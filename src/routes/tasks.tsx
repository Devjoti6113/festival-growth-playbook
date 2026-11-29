import { createFileRoute } from "@tanstack/react-router";
import { downloadCsv } from "@/lib/csv";
import { todayLocal } from "@/lib/dates";
import { useState } from "react";
import { Download, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useData, type Task, type TaskInput } from "@/lib/store";
import { fmtDate } from "@/lib/format";
import { PageHeader, Panel, Tag } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/tasks")({
  head: () => ({
    meta: [
      { title: "Tasks · CampusFest Growth Center" },
      { name: "description", content: "Campaign action items with owners, deadlines, status and priority, kept in your browser and confirmed before the analyst adds any." },
      { property: "og:title", content: "Tasks · CampusFest Growth Center" },
      { property: "og:description", content: "Campaign action items with owners, deadlines, status and priority, kept in your browser and confirmed before the analyst adds any." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Tasks,
});

type Draft = { title: string; description: string; owner: string; due_date: string; status: string; priority: string; campaign_id: string };
const blank: Draft = { title: "", description: "", owner: "", due_date: "", status: "todo", priority: "medium", campaign_id: "" };

function Tasks() {
  const { tasks, dataset, createTask, updateTask, deleteTask } = useData();
  const [filter, setFilter] = useState("all");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"deadline" | "priority" | "created">("deadline");
  const today = todayLocal();
  const owners = [...new Set(tasks.map((t) => t.owner).filter((o): o is string => !!o))].sort();
  const isOverdue = (t: Task) => t.status !== "done" && !!t.due_date && t.due_date < today;
  const [draft, setDraft] = useState<Draft>(blank);
  const [editing, setEditing] = useState<Task | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const prio: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
  const visible = tasks
    .filter((t) => (filter === "all" || (filter === "overdue" ? isOverdue(t) : t.status === filter)) && (ownerFilter === "all" || t.owner === ownerFilter))
    .sort((a, b) => sortBy === "deadline" ? (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") : sortBy === "priority" ? (prio[a.priority] ?? 9) - (prio[b.priority] ?? 9) : b.created_at.localeCompare(a.created_at));
  const overdueCount = tasks.filter(isOverdue).length;
  function start(task?: Task) {
    setEditing(task ?? null);
    setDraft(task ? { title: task.title, description: task.description ?? "", owner: task.owner ?? "", due_date: task.due_date ?? "", status: task.status, priority: task.priority, campaign_id: task.campaign_id ?? "" } : blank);
    setOpen(true);
  }
  async function save() {
    if (!draft.title.trim()) return toast.error("Task title is required");
    // New deadlines must be today or later; an existing task may keep its old deadline unchanged.
    const deadlineChanged = !editing || (editing.due_date ?? "") !== draft.due_date;
    if (draft.due_date && deadlineChanged && draft.due_date < todayLocal()) return toast.error("Deadline must be today or later");
    const input: TaskInput = { title: draft.title.trim(), description: draft.description || null, owner: draft.owner || null, due_date: draft.due_date || null, status: draft.status, priority: draft.priority, campaign_id: draft.campaign_id || null, source: editing?.source ?? "manual" };
    setSaving(true);
    try {
      if (editing) await updateTask(editing.id, input); else await createTask(input);
      toast.success(editing ? "Task updated" : "Task created"); setOpen(false);
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  }
  async function remove(task: Task) {
    if (!window.confirm(`Delete “${task.title}”?`)) return;
    try { await deleteTask(task.id); toast.success("Task deleted"); } catch (e) { toast.error((e as Error).message); }
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Insight → action → owner" title="Execution tasks">
        <Select value={filter} onValueChange={setFilter}><SelectTrigger className="w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="todo">To do</SelectItem><SelectItem value="in_progress">In progress</SelectItem><SelectItem value="done">Done</SelectItem><SelectItem value="blocked">Blocked</SelectItem><SelectItem value="overdue">Overdue{overdueCount ? ` (${overdueCount})` : ""}</SelectItem></SelectContent></Select>
        <Select value={ownerFilter} onValueChange={setOwnerFilter}><SelectTrigger className="w-40" aria-label="Owner"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All owners</SelectItem>{owners.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent></Select>
        <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}><SelectTrigger className="w-40" aria-label="Sort"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="deadline">Sort: deadline</SelectItem><SelectItem value="priority">Sort: priority</SelectItem><SelectItem value="created">Sort: newest</SelectItem></SelectContent></Select>
        <Button size="sm" variant="secondary" onClick={() => downloadCsv(`tasks_${today}.csv`, [["title", "description", "campaign", "owner", "deadline", "priority", "status", "source", "overdue"], ...visible.map((t) => [t.title, t.description, dataset.campaigns.find((c) => c.campaign_id === t.campaign_id)?.campaign_name ?? "", t.owner, t.due_date, t.priority, t.status, t.source, isOverdue(t) ? "yes" : "no"])])}><Download className="h-4 w-4" /> CSV</Button>
        <Button size="sm" onClick={() => start()}><Plus className="h-4 w-4" /> New task</Button>
      </PageHeader>
      <Panel title={`${visible.length} task${visible.length === 1 ? "" : "s"}`} subtitle="Manual and analyst-proposed actions share this list, saved in this browser. Analyst tasks appear only after confirmation in the chat.">
        {visible.length === 0 ? <div className="rounded border border-dashed border-border py-12 text-center"><p className="text-sm text-muted-foreground">No tasks in this view.</p><Button className="mt-3" variant="secondary" size="sm" onClick={() => start()}>Create the first task</Button></div> : <ul className="divide-y divide-border">{visible.map((t) => <li key={t.id} className="flex items-start gap-3 py-4 first:pt-0 last:pb-0">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><h3 className="font-medium">{t.title}</h3><Tag tone={t.source === "ai" ? "info" : "muted"}>{t.source === "ai" ? "AI · confirmed" : "Manual"}</Tag>{isOverdue(t) && <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-destructive">Overdue</span>}</div>
            {t.description && <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{t.description}</p>}
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm @xl:grid-cols-3 @4xl:grid-cols-5">
              <div className="min-w-0"><dt className="text-[10px] uppercase tracking-wider text-muted-foreground">Campaign</dt><dd className="truncate">{dataset.campaigns.find((c) => c.campaign_id === t.campaign_id)?.campaign_name ?? "—"}</dd></div>
              <div className="min-w-0"><dt className="text-[10px] uppercase tracking-wider text-muted-foreground">Owner</dt><dd className="truncate">{t.owner ?? "—"}</dd></div>
              <div className="min-w-0"><dt className="text-[10px] uppercase tracking-wider text-muted-foreground">Deadline</dt><dd className={`num truncate ${isOverdue(t) ? "text-destructive" : ""}`}>{fmtDate(t.due_date)}</dd></div>
              <div className="min-w-0"><dt className="text-[10px] uppercase tracking-wider text-muted-foreground">Priority</dt><dd className={`truncate capitalize ${t.priority === "urgent" ? "text-destructive" : t.priority === "high" ? "text-primary" : ""}`}>{t.priority}</dd></div>
              <div className="min-w-0"><dt className="text-[10px] uppercase tracking-wider text-muted-foreground">Status</dt><dd className={`truncate capitalize ${t.status === "done" ? "text-success" : t.status === "blocked" ? "text-destructive" : ""}`}>{t.status.replace("_", " ")}</dd></div>
            </dl>
          </div>
          <div className="flex shrink-0 gap-1"><Button size="icon" variant="ghost" aria-label={`Edit ${t.title}`} onClick={() => start(t)}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" aria-label={`Delete ${t.title}`} onClick={() => remove(t)}><Trash2 className="h-4 w-4" /></Button></div>
        </li>)}</ul>}
      </Panel>

      <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-w-xl"><DialogHeader><DialogTitle>{editing ? "Edit task" : "New task"}</DialogTitle></DialogHeader><div className="grid gap-3 sm:grid-cols-2"><div className="sm:col-span-2"><Label>Action</Label><Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="What needs to happen?" /></div><div className="sm:col-span-2"><Label>Evidence / completion notes</Label><Textarea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></div><div><Label htmlFor="task-owner">Owner</Label><Input id="task-owner" value={draft.owner} onChange={(e) => setDraft({ ...draft, owner: e.target.value })} /></div><div><Label htmlFor="task-deadline">Deadline</Label><Input id="task-deadline" type="date" min={todayLocal()} value={draft.due_date} onChange={(e) => setDraft({ ...draft, due_date: e.target.value })} /></div><div><Label>Campaign</Label><Select value={draft.campaign_id || "none"} onValueChange={(v) => setDraft({ ...draft, campaign_id: v === "none" ? "" : v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">No campaign</SelectItem>{dataset.campaigns.map((c) => <SelectItem key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</SelectItem>)}</SelectContent></Select></div><div><Label>Priority</Label><Select value={draft.priority} onValueChange={(v) => setDraft({ ...draft, priority: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["low", "medium", "high", "urgent"].map((v) => <SelectItem key={v} value={v} className="capitalize">{v}</SelectItem>)}</SelectContent></Select></div><div><Label>Status</Label><Select value={draft.status} onValueChange={(v) => setDraft({ ...draft, status: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todo">To do</SelectItem><SelectItem value="in_progress">In progress</SelectItem><SelectItem value="done">Done</SelectItem><SelectItem value="blocked">Blocked</SelectItem></SelectContent></Select></div></div><DialogFooter><Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save task"}</Button></DialogFooter></DialogContent></Dialog>
    </div>
  );
}
