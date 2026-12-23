"use client";
import { Download, Plus, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import { STAGE_LABEL, stagesFor } from "@/lib/domain";
import { countdown, day, downloadCsv, hoursUntil, isoDay, money, toDate, urgency, words } from "@/lib/format";
import { supabase, type Row, type Tables } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useData, type Stage } from "./data";
import { Fields } from "./fields";
import { LeadImport } from "./lead-import";
import { Button } from "./ui/button";
import { Card, CardTitle } from "./ui/card";
import { Input, Select } from "./ui/input";
import { ASSETS, EXITS } from "./deal-fields";

const ALL: Stage[] = (Object.keys(STAGE_LABEL) as Stage[]).filter((s) => s !== "dead");
const COLUMNS = { admin: ALL, dispo: ALL.slice(4), tc: ALL.slice(4) };
const OPEN_CONTRACT = ALL.slice(4, 12);

export function Pipeline() {
  const { me, deals, finById, txById, move, setOpenId, name } = useData();
  const [q, setQ] = useState("");
  const [asset, setAsset] = useState("");
  const [exit, setExit] = useState("");
  const [table, setTable] = useState(false);
  const [dead, setDead] = useState(false);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [drag, setDrag] = useState<Row<"deals">>();
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (deals ?? []).filter((d) => (d.stage === "dead") === dead && (!asset || d.asset_class === asset) && (!exit || d.exit_strategy === exit)
      && (!t || [d.street_address, d.city, d.state, d.zip, d.county].some((x) => x?.toLowerCase().includes(t))));
  }, [deals, q, asset, exit, dead]);
  if (!deals) return <p className="text-muted-foreground">Loading deals…</p>;

  const exportCsv = () => downloadCsv(`deals-${isoDay(new Date())}.csv`, shown.map((d) => {
    const f = finById.get(d.id);
    return { address: d.street_address, city: d.city, state: d.state, zip: d.zip, county: d.county, stage: STAGE_LABEL[d.stage], asset: d.asset_class, exit: d.exit_strategy,
      arv: d.arv_or_value, rehab: d.rehab_estimate, dispo_price: d.target_dispo_price, contract_price: f?.contract_price ?? null, buyer_price: f?.accepted_buyer_price ?? null,
      spread: f?.projected_spread ?? null, net_fee: f?.actual_net_fee ?? null, inspection: d.inspection_deadline, closing: d.closing_date };
  }));
  return (
    <div className="grid gap-4">
      {me.role === "admin" && <Kpis />}
      <div className="flex flex-wrap items-center gap-2">
        {me.role === "admin" && <Button size="sm" onClick={() => setAdding(!adding)}><Plus />Add lead</Button>}
        {me.role === "admin" && <Button size="sm" variant="outline" onClick={() => setImporting(!importing)}><Upload />Import</Button>}
        <Input aria-label="Search deals" placeholder="Search address or county" className="h-9 w-56" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select aria-label="Asset class" className="h-9 w-40" value={asset} onChange={(e) => setAsset(e.target.value)}><option value="">All assets</option>{ASSETS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}</Select>
        <Select aria-label="Exit strategy" className="h-9 w-40" value={exit} onChange={(e) => setExit(e.target.value)}><option value="">All exits</option>{EXITS.map((a) => <option key={a} value={a}>{words(a)}</option>)}</Select>
        <Button size="sm" variant="outline" onClick={() => setTable(!table)}>{table ? "Show board" : "Show table"}</Button>
        <Button size="sm" variant="outline" aria-pressed={dead} onClick={() => setDead(!dead)}>{dead ? "Show active" : "Show dead"}</Button>
        <Button size="sm" variant="outline" disabled={!shown.length} onClick={exportCsv}><Download />Export</Button>
      </div>
      {importing && <LeadImport done={() => setImporting(false)} />}
      {adding && <AddLead done={() => setAdding(false)} />}
      {table || dead ? (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr className="border-b text-left text-muted-foreground">{["Address", "Stage", "Asset", "Contract", "Spread", "Closing"].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>{shown.map((d) => { const f = finById.get(d.id); return (
              <tr key={d.id} className="border-b last:border-0 hover:bg-muted">
                <td className="p-3"><button className="text-left font-medium underline-offset-4 hover:underline" onClick={() => setOpenId(d.id)}>{d.street_address}</button><p className="text-muted-foreground">{[d.city, d.state].filter(Boolean).join(", ")}</p></td>
                <td className="p-3">{STAGE_LABEL[d.stage]}{d.dead_reason && <p className="text-muted-foreground">{words(d.dead_reason)}</p>}</td><td className="p-3">{ASSETS.find((a) => a.value === d.asset_class)?.label}</td>
                <td className="p-3 tabular-nums">{money(f?.contract_price)}</td><td className="p-3 tabular-nums">{money(f?.projected_spread)}</td><td className="p-3">{day(d.closing_date)}</td>
              </tr>); })}</tbody>
          </table>
          {!shown.length && <p className="p-4 text-sm text-muted-foreground">No deals match.</p>}
        </div>
      ) : (
        <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-4">
          {COLUMNS[me.role].map((s) => {
            const col = shown.filter((d) => d.stage === s);
            const ok = drag && drag.stage !== s && stagesFor(me.role, drag.stage).includes(s);
            return (
              <section key={s} aria-label={STAGE_LABEL[s]} className={cn("w-64 shrink-0 rounded-lg bg-muted p-2", ok && "outline-2 outline-dashed outline-primary")}
                onDragOver={(e) => ok && e.preventDefault()} onDrop={() => { if (ok) void move(drag.id, s); setDrag(undefined); }}>
                <h2 className="flex justify-between px-1 pb-2 text-sm font-medium">{STAGE_LABEL[s]}<span className="tabular-nums text-muted-foreground">{col.length}</span></h2>
                <div className="grid min-h-16 content-start gap-2">
                  {col.slice(0, 100).map((d) => {
                    const f = finById.get(d.id), emd = txById.get(d.id);
                    const next = d.stage === "closed_funded" ? null : d.contracted_at
                      ? d.emd_due_at && emd && ["pending", "wired"].includes(emd.emd_status) && ["assigned", "emd_title_open", "due_diligence", "clear_to_close"].includes(d.stage) ? ["EMD", d.emd_due_at] as const
                        : d.inspection_deadline && hoursUntil(d.inspection_deadline) > 0 ? ["Inspection", d.inspection_deadline] as const
                        : d.closing_date ? ["Closing", d.closing_date] as const : null
                      : d.next_follow_up_at ? ["Follow up", d.next_follow_up_at] as const : null;
                    return (
                      <button key={d.id} draggable={stagesFor(me.role, d.stage).length > 0} onDragStart={() => setDrag(d)} onDragEnd={() => setDrag(undefined)} onClick={() => setOpenId(d.id)}
                        className="rounded-md border bg-card p-3 text-left text-sm hover:border-primary focus-visible:outline-2 focus-visible:outline-ring">
                        <span className="block font-medium">{d.street_address}</span>
                        <span className="block text-muted-foreground">{[d.city, d.state].filter(Boolean).join(", ")}</span>
                        {f?.projected_spread != null ? <span className="mt-1 block tabular-nums">Spread {money(f.projected_spread)}</span>
                          : d.target_dispo_price != null && <span className="mt-1 block tabular-nums">Asking {money(d.target_dispo_price)}</span>}
                        {next && <span className={cn("mt-1 block", urgency(next[1]))}>{next[0]}: {countdown(next[1])}</span>}
                        {me.role === "admin" && d.assigned_dispo_id && <span className="mt-1 block text-xs text-muted-foreground">{name(d.assigned_dispo_id)}</span>}
                      </button>);
                  })}
                  {col.length > 100 && <p className="p-2 text-xs text-muted-foreground">{col.length - 100} more. Search or use the table.</p>}
                </div>
              </section>);
          })}
        </div>
      )}
      {!deals.length && <p className="text-sm text-muted-foreground">{me.role === "admin" ? "No deals yet. Add your first lead or import a file." : "Deals appear here once they go under contract."}</p>}
    </div>
  );
}

function Kpis() {
  const { deals, finById, txById } = useData();
  const active = (deals ?? []).filter((d) => OPEN_CONTRACT.includes(d.stage));
  const fees = active.reduce((s, d) => s + Number(finById.get(d.id)?.projected_spread ?? 0), 0);
  const emd = active.filter((d) => ALL.indexOf(d.stage) >= ALL.indexOf("assigned") && ["pending", "wired"].includes(txById.get(d.id)?.emd_status ?? "")).length;
  const soon = active.filter((d) => d.closing_date && hoursUntil(d.closing_date) > 0 && hoursUntil(d.closing_date) < 15 * 24).length;
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-4">
      {[["Active contracts", active.length], ["Projected fees", money(fees)], ["EMDs outstanding", emd], ["Closing in 14 days", soon]].map(([k, v]) =>
        <div key={k} className="bg-card p-4"><dt className="text-sm text-muted-foreground">{k}</dt><dd className="text-2xl font-semibold tabular-nums">{v}</dd></div>)}
    </dl>
  );
}

function AddLead({ done }: { done: () => void }) {
  const { setOpenId, refetchDeals } = useData();
  return (
    <Card className="max-w-2xl">
      <CardTitle className="mb-3">New lead</CardTitle>
      <Fields always saveLabel="Add lead" row={{ asset_class: "sfr" }} fields={[
        { name: "street_address", label: "Street address", wide: true }, { name: "city", label: "City" }, { name: "state", label: "State (two letters)" },
        { name: "asset_class", label: "Asset class", type: "select", options: ASSETS }, { name: "asking_price", label: "Asking price", type: "money" },
        { name: "full_name", label: "Seller name" }, { name: "phone", label: "Seller phone", type: "tel" }]}
        onSave={async (v) => {
          if (!v.street_address) return "Enter a street address";
          const { full_name, phone, asking_price, ...deal } = v;
          if (deal.state) deal.state = String(deal.state).toUpperCase();
          if (!deal.asset_class) delete deal.asset_class;
          const { data, error } = await supabase().from("deals").insert(deal as Tables["deals"]["Insert"]).select("id").single();
          if (error) return error.message;
          const rest = await Promise.all([
            full_name || phone ? supabase().from("sellers").insert({ deal_id: data.id, full_name: String(full_name || "Unknown"), phone: phone as string | null }) : null,
            asking_price != null ? supabase().from("deal_financials").update({ asking_price: asking_price as number }).eq("deal_id", data.id) : null]);
          await refetchDeals(); setOpenId(data.id); done();
          return rest.find((r) => r?.error)?.error?.message;
        }} />
    </Card>
  );
}

export function FollowUps() {
  const { deals, setOpenId, say, refetchDeals } = useData();
  const end = toDate(isoDay(new Date())).getTime();
  const due = (deals ?? []).filter((d) => d.next_follow_up_at && d.stage !== "dead" && d.stage !== "closed_funded" && new Date(d.next_follow_up_at).getTime() <= end)
    .sort((a, b) => a.next_follow_up_at!.localeCompare(b.next_follow_up_at!));
  const ids = due.map((d) => d.id).join();
  const [phones, setPhones] = useState<{ ids: string; rows: Row<"sellers">[] }>();
  if (phones?.ids !== ids && ids) {
    setPhones({ ids, rows: phones?.rows ?? [] });
    void supabase().from("sellers").select("*").in("deal_id", ids.split(",").slice(0, 200)).then(({ data }) => data && setPhones({ ids, rows: data }));
  }
  async function push(id: string, days: number) {
    const d = new Date(); d.setDate(d.getDate() + days); d.setHours(10, 0, 0, 0);
    const { error } = await supabase().from("deals").update({ next_follow_up_at: d.toISOString() }).eq("id", id);
    say(error?.message ?? `Next follow-up ${day(d.toISOString())}`, Boolean(error));
    await refetchDeals();
  }
  return (
    <div className="grid max-w-3xl gap-3">
      <h1 className="text-xl font-semibold">Due today or overdue</h1>
      {!due.length && <p className="text-muted-foreground">You are caught up. Set a next follow-up on a deal and it shows here when due.</p>}
      {due.map((d) => {
        const s = phones?.rows.find((x) => x.deal_id === d.id);
        return (
          <Card key={d.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div><button className="text-left font-medium hover:underline" onClick={() => setOpenId(d.id)}>{d.street_address}</button>
              <p className="text-sm">{s?.full_name} {s?.dnc_flag ? <strong className="text-destructive">Do not call</strong> : s?.phone && <a className="text-primary underline" href={`tel:${s.phone}`}>{s.phone}</a>}</p>
              <p className={cn("text-sm", urgency(d.next_follow_up_at!))}>{countdown(d.next_follow_up_at!)}</p></div>
            <div className="flex gap-2">{[1, 3, 7].map((n) => <Button key={n} size="sm" variant="outline" onClick={() => void push(d.id, n)}>+{n} day{n > 1 && "s"}</Button>)}</div>
          </Card>);
      })}
    </div>
  );
}
