import { useState } from "react";
import { toast } from "sonner";
import { useData } from "@/lib/store";
import type { Campaign, CampaignStatus } from "@/lib/data/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function CampaignEditor({ campaign, trigger }: { campaign?: Campaign; trigger: React.ReactNode }) {
  const { dataset, saveSheet } = useData();
  const blank: Campaign = { campaign_id: "", campaign_name: "", channel: "", target_audience: "", objective: "", owner_id: "", owner_name: "", created_at: new Date().toISOString().slice(0, 19), planned_start_at: "", planned_end_at: "", status: "active", planned_budget_inr: null };
  const [f, setF] = useState<Campaign>(campaign ?? blank);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Campaign>(k: K, v: Campaign[K]) => setF((x) => ({ ...x, [k]: v }));

  async function save() {
    if (!f.campaign_name.trim()) return toast.error("Give the campaign a name");
    setSaving(true);
    try {
      let rows: Campaign[];
      if (campaign) rows = dataset.campaigns.map((c) => (c.campaign_id === campaign.campaign_id ? f : c));
      else {
        const n = dataset.campaigns.reduce((m, c) => Math.max(m, Number(c.campaign_id.replace(/\D/g, "")) || 0), 0) + 1;
        rows = [...dataset.campaigns, { ...f, campaign_id: `C${String(n).padStart(2, "0")}` }];
      }
      await saveSheet("campaigns", rows, `${campaign ? "Updated" : "Added"} campaign ${f.campaign_name}`);
      toast.success("Campaign saved");
      setOpen(false);
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) setF(campaign ?? blank); }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{campaign ? `Edit ${campaign.campaign_name}` : "New campaign"}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2"><Label>Name</Label><Input value={f.campaign_name} onChange={(e) => set("campaign_name", e.target.value)} /></div>
          <div><Label>Channel</Label><Input value={f.channel} onChange={(e) => set("channel", e.target.value)} /></div>
          <div><Label>Owner</Label><Input value={f.owner_name} onChange={(e) => set("owner_name", e.target.value)} /></div>
          <div><Label>Status</Label>
            <Select value={f.status ?? "active"} onValueChange={(v) => set("status", v as CampaignStatus)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="paused">Paused</SelectItem><SelectItem value="stopped">Stopped</SelectItem></SelectContent>
            </Select>
          </div>
          <div><Label>Planned budget (₹)</Label><Input type="number" value={f.planned_budget_inr ?? ""} onChange={(e) => set("planned_budget_inr", e.target.value === "" ? null : Number(e.target.value))} /></div>
          <div><Label>Planned start</Label><Input type="date" value={f.planned_start_at.slice(0, 10)} onChange={(e) => set("planned_start_at", `${e.target.value}T09:00:00`)} /></div>
          <div><Label>Planned end</Label><Input type="date" value={f.planned_end_at.slice(0, 10)} onChange={(e) => set("planned_end_at", `${e.target.value}T20:00:00`)} /></div>
          <div className="col-span-2"><Label>Target audience</Label><Input value={f.target_audience} onChange={(e) => set("target_audience", e.target.value)} /></div>
          <div className="col-span-2"><Label>Objective</Label><Input value={f.objective} onChange={(e) => set("objective", e.target.value)} /></div>
        </div>
        <DialogFooter><Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
