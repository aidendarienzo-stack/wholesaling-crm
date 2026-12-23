"use client";
import { FileText, Upload } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { STAGE_LABEL } from "@/lib/domain";
import { countdown, day, money, pofFresh, urgency, when, words } from "@/lib/format";
import { supabase, type Enum, type Row, type Tables } from "@/lib/supabase";
import { useLiveTable } from "@/lib/use-live-table";
import { cn } from "@/lib/utils";
import { useData, type Stage } from "./data";
import { ESCROW, TRANSACTION } from "./deal-fields";
import { patch } from "./deal-panel";
import { Fields } from "./fields";
import { Button } from "./ui/button";
import { CardTitle } from "./ui/card";
import { Input, Select } from "./ui/input";

type Deal = { deal: Row<"deals"> };
export const buyerName = (b?: Row<"buyers">) => b?.entity_name || b?.contact_name || b?.managing_member || "Buyer";
export function Pof({ buyer }: { buyer: Row<"buyers"> }) {
  return <span className={cn("text-xs", pofFresh(buyer.pof_date) ? "text-success" : "text-warning")}>{!buyer.pof_date ? "No proof of funds" : pofFresh(buyer.pof_date) ? `POF ${day(buyer.pof_date)}` : `POF expired (${day(buyer.pof_date)})`}</span>;
}

export function Offers({ deal }: Deal) {
  const { me, say, move } = useData();
  const canEdit = me.role !== "tc" && deal.contracted_at != null;
  const { rows, refetch } = useLiveTable("offers", { filter: { column: "deal_id", value: deal.id } });
  const [buyers, setBuyers] = useState<Map<string, Row<"buyers">>>(new Map());
  const [matches, setMatches] = useState<Row<"buyers">[]>();
  const [picked, setPicked] = useState<Row<"buyers">>();
  const ids = [...new Set(rows?.map((o) => o.buyer_id))].sort().join();
  useEffect(() => {
    if (ids) void supabase().from("buyers").select("*").in("id", ids.split(",")).then(({ data }) => data && setBuyers(new Map(data.map((b) => [b.id, b]))));
  }, [ids]);
  const list = [...(rows ?? [])].sort((a, b) => Number(b.status === "accepted") - Number(a.status === "accepted") || b.offer_amount - a.offer_amount);

  async function setStatus(o: Row<"offers">, status: Enum<"offer_status">) {
    const current = rows?.find((x) => x.status === "accepted" && x.id !== o.id);
    if (status === "accepted" && current) return say(`${buyerName(buyers.get(current.buyer_id))}'s offer is already accepted. Change that one first.`, true);
    const { error } = await supabase().from("offers").update({ status }).eq("id", o.id);
    if (error) say(error.message, true);
    await refetch();
  }
  async function findMatches() {
    const { data, error } = await supabase().rpc("match_buyers", { p_deal: deal.id });
    if (error) say(error.message, true); else setMatches(data);
  }
  return (<>
    <section className="grid gap-3"><CardTitle>Offers</CardTitle>
      {!list.length && <p className="text-sm text-muted-foreground">{me.role === "tc" ? "The accepted offer shows here." : deal.contracted_at ? "No offers yet. Find buyers below, then log what they offer." : "Offers open once the deal is under contract."}</p>}
      {list.length > 0 && <div className="overflow-x-auto rounded-lg border bg-card"><table className="w-full min-w-[640px] text-sm">
        <thead><tr className="border-b text-left text-muted-foreground">{["Buyer", "Offer", "EMD", "Hard in", "Closes in", "Funding", "Status"].map((h) => <th key={h} className="p-2 font-medium">{h}</th>)}</tr></thead>
        <tbody>{list.map((o) => { const b = buyers.get(o.buyer_id); return (
          <tr key={o.id} className={cn("border-b last:border-0", o.status === "accepted" && "bg-muted")}>
            <td className="p-2"><p className="font-medium">{buyerName(b)}</p>{b && <Pof buyer={b} />}</td><td className="p-2 font-medium tabular-nums">{money(o.offer_amount)}</td><td className="p-2 tabular-nums">{money(o.emd_amount)}</td>
            <td className="p-2">{o.emd_hard_window_hours} hr</td><td className="p-2">{o.closing_days ? `${o.closing_days} days` : "—"}</td><td className="p-2">{words(o.financing_type)}</td>
            <td className="p-2">{canEdit ? <Select aria-label={`Status of ${buyerName(b)} offer`} className="h-9 w-32" value={o.status} onChange={(e) => void setStatus(o, e.target.value as Enum<"offer_status">)}>{["submitted", "countered", "accepted", "backup", "rejected"].map((s) => <option key={s} value={s}>{words(s)}</option>)}</Select> : words(o.status)}</td>
          </tr>); })}</tbody></table></div>}
      {canEdit && list[0]?.status === "accepted" && ["under_contract", "dispo_prep", "active_marketing", "offers_received"].includes(deal.stage) && (
        <div className="flex flex-wrap items-center gap-3"><Button size="sm" onClick={() => void move(deal.id, "assigned")}>Hand off to TC</Button>
          <p className="text-sm text-muted-foreground">Needs the signed assignment in Files and a proof-of-funds date on the buyer.</p></div>)}
    </section>
    {canEdit && <section className="grid gap-3"><CardTitle>Find buyers</CardTitle>
      <BuyerSearch onPick={setPicked} />
      <div><Button size="sm" variant="outline" onClick={() => void findMatches()}>Match buyers to this deal</Button></div>
      {matches && <ul className="divide-y rounded-lg border bg-card">
        {!matches.length && <li className="p-3 text-sm text-muted-foreground">No buyer's criteria fit this deal's state, type and price.</li>}
        {matches.map((b) => <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
          <div><p className="font-medium">{buyerName(b)}{b.is_vip && " (VIP)"}</p><p className="text-muted-foreground">{[b.contact_name, b.phone, b.email].filter(Boolean).join(" · ")}</p><Pof buyer={b} /></div>
          <div className="flex gap-2">{b.phone && <Button asChild size="sm" variant="outline"><a href={`tel:${b.phone}`}>Call</a></Button>}<Button size="sm" variant="outline" onClick={() => setPicked(b)}>Log offer</Button></div></li>)}
      </ul>}
      {picked && <div className="grid gap-3 rounded-lg border bg-card p-4"><p className="font-medium">Offer from {buyerName(picked)}</p>
        <Fields key={picked.id} always saveLabel="Save offer" row={{ emd_hard_window_hours: 48, financing_type: "cash" }} fields={[
          { name: "offer_amount", label: "Offer", type: "money" }, { name: "emd_amount", label: "EMD", type: "money" }, { name: "emd_hard_window_hours", label: "EMD goes hard in (hours)", type: "number" },
          { name: "closing_days", label: "Closes in (days)", type: "number" }, { name: "financing_type", label: "Funding", type: "select", options: ["cash", "hard_money", "private", "creative"] }, { name: "notes", label: "Notes", type: "area", wide: true }]}
          onSave={async (c) => {
            if (!c.offer_amount) return "Enter the offer amount";
            for (const k of ["emd_hard_window_hours", "financing_type"]) if (c[k] == null) delete c[k];
            const { error } = await supabase().from("offers").insert({ ...c, deal_id: deal.id, buyer_id: picked.id } as Tables["offers"]["Insert"]);
            if (error) return error.message;
            setPicked(undefined); await refetch();
          }} /></div>}
    </section>}
  </>);
}

function BuyerSearch({ onPick }: { onPick: (b: Row<"buyers">) => void }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Row<"buyers">[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) return setFound([]);
    let live = true;
    const t = setTimeout(async () => { const { data } = await searchBuyers(q).limit(8); if (live) setFound(data ?? []); }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  return <div className="grid gap-1"><Input aria-label="Search buyers" placeholder="Search buyers by LLC, name, phone or email" value={q} onChange={(e) => setQ(e.target.value)} />
    {found.map((b) => <button key={b.id} className="rounded-md border bg-card p-2 text-left text-sm hover:border-primary" onClick={() => { onPick(b); setQ(""); }}>{buyerName(b)} <span className="text-muted-foreground">{b.contact_name}</span></button>)}</div>;
}
export function searchBuyers(q: string) {
  const base = supabase().from("buyers").select("*", { count: "exact" });
  const t = q.trim().replace(/["\\%*]/g, "");
  return t ? base.or(["entity_name", "managing_member", "contact_name", "phone", "email"].map((c) => `${c}.ilike."%${t}%"`).join(",")) : base;
}

export function Closing({ deal }: Deal) {
  const { me, say, txById } = useData();
  const by = { filter: { column: "deal_id" as const, value: deal.id } };
  const canEdit = me.role !== "dispo";
  const tx = useLiveTable("tc_transactions", by), escrow = useLiveTable("tc_escrow", by), list = useLiveTable("tc_checklist_items", { ...by, orderBy: "created_at" });
  const [title, setTitle] = useState("");
  const [cat, setCat] = useState<Enum<"checklist_category">>("title_lien");
  const t = tx.rows?.[0] ?? txById.get(deal.id), e = escrow.rows?.[0];
  const cats: [Enum<"checklist_category">, string][] = [["contract", "Contract"], ["emd", "EMD"], ["title_lien", "Title and liens"], ["payoff_hoa", "Payoffs and HOA"], ["closing_hud", "Closing"]];
  async function item(id: string, c: Tables["tc_checklist_items"]["Update"]) { const err = await patch("tc_checklist_items", "id", id, c); if (err) say(err, true); await list.refetch(); }
  return (<>
    {deal.emd_due_at && t && ["pending", "wired"].includes(t.emd_status) && deal.stage !== "dead" && <p className={cn("rounded-lg border bg-card p-3 text-sm font-medium", urgency(deal.emd_due_at))}>EMD due {when(deal.emd_due_at)}, {countdown(deal.emd_due_at)}</p>}
    {t && <section className="grid gap-3"><CardTitle>EMD and closing</CardTitle><Fields readOnly={!canEdit} row={t} fields={TRANSACTION} onSave={async (c) => { if ("emd_status" in c && !c.emd_status) return "Pick an EMD status"; const err = await patch("tc_transactions", "deal_id", deal.id, c); await tx.refetch(); return err; }} />
      <p className="text-sm text-muted-foreground">Closing date: {day(deal.closing_date)}</p></section>}
    {canEdit && <section className="grid gap-3"><CardTitle>Checklist <span className="font-normal text-muted-foreground">{list.rows?.filter((i) => i.is_completed).length ?? 0} of {list.rows?.length ?? 0} done</span></CardTitle>
      {cats.map(([c, label]) => { const items = list.rows?.filter((i) => i.category === c); return items?.length ? <div key={c}><h3 className="text-sm text-muted-foreground">{label}</h3>
        <ul className="divide-y">{items.map((i) => <li key={i.id} className="flex items-center gap-3 py-2 text-sm">
          <label className="flex flex-1 items-center gap-3"><input type="checkbox" className="size-4 accent-primary" checked={i.is_completed} onChange={(ev) => void item(i.id, { is_completed: ev.target.checked })} />
            <span className={cn(i.is_completed && "text-muted-foreground line-through")}>{i.title}</span></label>
          {!i.is_completed && i.due_date && <span className={urgency(i.due_date)}>{countdown(i.due_date)}</span>}
          <Input type="date" aria-label={`Due date for ${i.title}`} className="h-9 w-36" value={i.due_date ?? ""} onChange={(ev) => void item(i.id, { due_date: ev.target.value || null })} /></li>)}</ul></div> : null; })}
      <form className="flex flex-wrap gap-2" onSubmit={async (ev) => { ev.preventDefault(); if (!title.trim()) return; const { error } = await supabase().from("tc_checklist_items").insert({ deal_id: deal.id, title: title.trim(), category: cat }); if (error) say(error.message, true); else setTitle(""); await list.refetch(); }}>
        <Input aria-label="New checklist item" placeholder="Add an item" className="h-9 min-w-40 flex-1" value={title} onChange={(ev) => setTitle(ev.target.value)} />
        <Select aria-label="Category" className="h-9 w-40" value={cat} onChange={(ev) => setCat(ev.target.value as typeof cat)}>{cats.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select><Button size="sm" variant="outline">Add</Button></form></section>}
    {canEdit && e && <section className="grid gap-3"><CardTitle>Title and escrow</CardTitle><Fields row={e} fields={ESCROW} onSave={async (c) => { const err = await patch("tc_escrow", "deal_id", deal.id, c); await escrow.refetch(); return err; }} /></section>}
  </>);
}

const DOCS: [Enum<"document_category">, string, ("dispo" | "tc")[]][] = [
  ["psa", "Signed PSA", []], ["assignment", "Assignment agreement", ["dispo"]], ["pof", "Proof of funds", ["dispo"]], ["emd_receipt", "EMD receipt", ["tc"]], ["title_commitment", "Title commitment", ["tc"]],
  ["lien_search", "Lien search", ["tc"]], ["payoff", "Payoff", ["tc"]], ["hud_alta", "HUD / ALTA", ["tc"]], ["addendum", "Addendum", ["tc"]], ["photos", "Photos", ["dispo"]]];
export function Files({ deal }: Deal) {
  const { me, say, name } = useData();
  const { rows, refetch } = useLiveTable("documents", { filter: { column: "deal_id", value: deal.id }, orderBy: "created_at", newestFirst: true });
  const [busy, setBusy] = useState<string>();
  async function upload(cat: string, files: FileList) {
    setBusy(cat);
    for (const file of files) {
      const path = `${deal.id}/${cat}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]+/g, "_").slice(-80)}`;
      const up = await supabase().storage.from("deal-files").upload(path, file);
      const err = up.error ?? (await supabase().from("documents").insert({ deal_id: deal.id, category: cat as Enum<"document_category">, file_name: file.name, storage_path: path })).error;
      if (err) { say(`${file.name}: ${err.message}`, true); break; }
    }
    setBusy(undefined); await refetch();
  }
  async function open(path: string) {
    const w = window.open("", "_blank"); // opened first so the browser does not block it
    const { data, error } = await supabase().storage.from("deal-files").createSignedUrl(path, 300);
    if (error) { w?.close(); return say(error.message, true); }
    if (w) { w.opener = null; w.location.href = data.signedUrl; } else location.href = data.signedUrl;
  }
  async function remove(d: Row<"documents">) {
    if (!window.confirm(`Delete ${d.file_name} for good?`)) return;
    const { error } = await supabase().from("documents").delete().eq("id", d.id);
    if (error) return say(error.message, true);
    await supabase().storage.from("deal-files").remove([d.storage_path]); await refetch();
  }
  return <ul className="divide-y rounded-lg border bg-card">{DOCS.map(([cat, label, roles]) => {
    const files = rows?.filter((d) => d.category === cat) ?? [];
    const can = me.role === "admin" || (deal.contracted_at && roles.includes(me.role));
    return <li key={cat} className="grid gap-2 p-3 text-sm"><div className="flex items-center justify-between gap-3"><p className="font-medium">{label}{!files.length && <span className="font-normal text-muted-foreground"> · none visible</span>}</p>
      {can && <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border px-3 hover:bg-muted focus-within:outline-2 focus-within:outline-ring"><Upload className="size-4" />{busy === cat ? "Uploading…" : "Upload"}
        <input type="file" multiple className="sr-only" aria-label={`Upload ${label}`} disabled={Boolean(busy)} onChange={(e) => { if (e.target.files?.length) void upload(cat, e.target.files).then(() => { e.target.value = ""; }); }} /></label>}</div>
      {files.map((d) => <div key={d.id} className="flex items-center justify-between gap-2"><button className="flex min-w-0 items-center gap-2 text-left text-primary underline" onClick={() => void open(d.storage_path)}><FileText className="size-4 shrink-0" /><span className="truncate">{d.file_name}</span></button>
        <span className="shrink-0 text-muted-foreground">{name(d.uploaded_by)}, {day(d.created_at)}{me.role === "admin" && <button className="ml-3 text-destructive underline" onClick={() => void remove(d)}>Delete</button>}</span></div>)}</li>;
  })}</ul>;
}

export function Activity({ dealId, buyerId }: { dealId?: string; buyerId?: string }) {
  const { me, people, name, say } = useData();
  const { rows, refetch } = useLiveTable("activities", { filter: dealId ? { column: "deal_id", value: dealId } : { column: "buyer_id", value: buyerId! }, orderBy: "created_at", newestFirst: true });
  const [body, setBody] = useState("");
  const [type, setType] = useState<Enum<"activity_type">>("note");
  const [shared, setShared] = useState(me.role !== "admin");
  const [tag, setTag] = useState<string[]>([]);
  const save = useCallback(async () => {
    if (!body.trim()) return;
    const { error } = await supabase().from("activities").insert({ deal_id: dealId, buyer_id: buyerId, type, body: body.trim(), visibility: shared ? "team" : "admin", mentions: shared ? tag : [] });
    if (error) return say(error.message, true);
    setBody(""); setTag([]); await refetch();
  }, [body, dealId, buyerId, type, shared, tag, refetch, say]);
  const text = (a: Row<"activities">) => a.type !== "stage_change" ? a.body : a.body.split(" -> ").map((s) => STAGE_LABEL[s as Stage] ?? s).join(" → ");
  return (<>
    <form className="grid gap-3 rounded-lg border bg-card p-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <textarea aria-label="Note" placeholder="What happened?" className="min-h-20 rounded-md border bg-card p-3 text-base sm:text-sm" value={body} onChange={(e) => setBody(e.target.value)} />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Select aria-label="Type" className="h-9 w-28" value={type} onChange={(e) => setType(e.target.value as typeof type)}>{["note", "call", "sms", "email"].map((t) => <option key={t} value={t}>{t === "sms" ? "Text" : words(t)}</option>)}</Select>
        {me.role === "admin" && <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-primary" checked={shared} onChange={(e) => setShared(e.target.checked)} />Share with team</label>}
        {shared && people.filter((p) => p.id !== me.id && p.is_active).map((p) => <label key={p.id} className="flex items-center gap-1"><input type="checkbox" className="size-4 accent-primary" checked={tag.includes(p.id)} onChange={(e) => setTag(e.target.checked ? [...tag, p.id] : tag.filter((x) => x !== p.id))} />@{p.full_name || p.email}</label>)}
        <Button size="sm" className="ml-auto" disabled={!body.trim()}>Save</Button></div></form>
    <ol className="divide-y">{rows?.map((a) => <li key={a.id} className="py-3 text-sm"><p className="whitespace-pre-wrap break-words">{text(a)}</p>
      <p className="text-xs text-muted-foreground">{a.type === "sms" ? "Text" : words(a.type)} · {a.actor_id ? name(a.actor_id) : "System"} · {when(a.created_at)}{me.role === "admin" && a.visibility === "admin" && " · Only you"}</p></li>)}</ol>
  </>);
}
