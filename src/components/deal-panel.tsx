"use client";
import { Copy, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { STAGE_LABEL, stagesFor } from "@/lib/domain";
import { money } from "@/lib/format";
import { anyTable, supabase, type Enum, type Row, type Tables } from "@/lib/supabase";
import { useLiveTable } from "@/lib/use-live-table";
import { usePresence } from "@/lib/use-presence";
import { cn } from "@/lib/utils";
import { Toast, useData, type Stage } from "./data";
import { ASSETS, DATES, INCOME, LAND, PRICES, PRIVATE, PROPERTY, SELLER, VALUE } from "./deal-fields";
import { Activity, Closing, Files, Offers } from "./deal-tabs";
import { Fields } from "./fields";
import { Button } from "./ui/button";
import { CardTitle } from "./ui/card";
import { Input, Select } from "./ui/input";

const TABS = ["Overview", "Numbers", "Offers", "Closing", "Files", "Activity"] as const;
type Tab = (typeof TABS)[number];

/** Saves changed fields on a record and returns an error message, if any. */
export async function patch(table: keyof Tables, key: string, id: string, changes: Record<string, unknown>) {
  const { data, error } = await anyTable(table).update(changes as never).eq(key, id).select(key);
  return error?.message ?? (data?.length ? undefined : "This record is no longer available to you.");
}

export function DealPanel({ deal }: { deal: Row<"deals"> }) {
  const { me, setOpenId, move, say } = useData();
  const [tab, setTab] = useState<Tab>(me.role === "tc" ? "Closing" : me.role === "dispo" ? "Offers" : "Overview");
  const others = usePresence(deal.id, { id: me.id, name: me.full_name || me.email });
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const options = stagesFor(me.role, deal.stage);

  async function copySheet() {
    // Contract price is left out on purpose: this goes to buyers.
    const lines = [
      `${deal.street_address}, ${[deal.city, deal.state, deal.zip].filter(Boolean).join(" ")}`, ASSETS.find((a) => a.value === deal.asset_class)?.label,
      deal.target_dispo_price != null && `Price: ${money(deal.target_dispo_price)}`, deal.arv_or_value != null && `ARV / value: ${money(deal.arv_or_value)}`,
      deal.rehab_estimate != null && `Rehab estimate: ${money(deal.rehab_estimate)}`, deal.noi != null && `NOI: ${money(deal.noi)}`, deal.cap_rate != null && `Cap rate: ${deal.cap_rate}%`,
      deal.occupancy_pct != null && `Occupancy: ${deal.occupancy_pct}%`, deal.acreage != null && `Acreage: ${deal.acreage}`, deal.zoning && `Zoning: ${deal.zoning}`,
    ].filter(Boolean);
    try { await navigator.clipboard.writeText(lines.join("\n")); say("Deal sheet copied"); } catch { say("Your browser blocked copying", true); }
  }
  return (
    <dialog ref={ref} onClose={() => setOpenId(undefined)} onClick={(e) => e.target === e.currentTarget && ref.current?.close()} aria-label={deal.street_address}
      className="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-full max-w-3xl border-l bg-background text-foreground backdrop:bg-black/40">
      <div className="flex h-full flex-col">
        <header className="grid gap-3 border-b bg-card p-4 pb-0">
          <div className="flex items-start justify-between gap-3">
            <div><h1 className="text-xl font-semibold">{deal.street_address}</h1>
              <p className="text-sm text-muted-foreground">{[deal.city, deal.state, deal.zip].filter(Boolean).join(" ")}{others.length > 0 && ` · Also viewing: ${others.join(", ")}`}</p></div>
            <Button variant="ghost" size="sm" aria-label="Close deal" onClick={() => ref.current?.close()}><X /></Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {options.length ? (
              <Select aria-label="Stage" className="h-9 w-52" value={deal.stage} onChange={(e) => void move(deal.id, e.target.value as Stage)}>
                {!options.includes(deal.stage) && <option value={deal.stage} disabled>{STAGE_LABEL[deal.stage]}</option>}
                {options.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
              </Select>) : <p className="text-sm font-medium">{STAGE_LABEL[deal.stage]}</p>}
            {me.role === "admin" && deal.stage !== "dead" && (
              <Select aria-label="Mark dead" className="h-9 w-36" value="" onChange={(e) => void move(deal.id, "dead", e.target.value as Enum<"dead_reason">)}>
                <option value="">Mark dead…</option>{[["seller_backed_out", "Seller backed out"], ["title_defect", "Title defect"], ["buyer_defaulted", "Buyer defaulted"], ["numbers_didnt_work", "Numbers didn't work"], ["other", "Other"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>)}
            {me.role !== "tc" && <Button variant="outline" size="sm" onClick={() => void copySheet()}><Copy />Copy deal sheet</Button>}
          </div>
          <nav className="-mx-4 flex overflow-x-auto px-4">{TABS.filter((t) => t !== "Closing" || deal.contracted_at).map((t) =>
            <button key={t} aria-current={t === tab ? "true" : undefined} onClick={() => setTab(t)} className={cn("border-b-2 px-3 py-2 text-sm", t === tab ? "border-primary font-medium" : "border-transparent text-muted-foreground")}>{t}</button>)}</nav>
        </header>
        <div className="grid flex-1 content-start gap-6 overflow-y-auto p-4">
          {tab === "Overview" && <Overview deal={deal} />}
          {tab === "Numbers" && <Numbers deal={deal} />}
          {tab === "Offers" && <Offers deal={deal} />}
          {tab === "Closing" && <Closing deal={deal} />}
          {tab === "Files" && <Files deal={deal} />}
          {tab === "Activity" && <Activity dealId={deal.id} />}
        </div>
      </div>
      <Toast />
    </dialog>
  );
}

function Overview({ deal }: { deal: Row<"deals"> }) {
  const { me, people, refetchDeals, say, setOpenId } = useData();
  const admin = me.role === "admin";
  const byDeal = { filter: { column: "deal_id" as const, value: deal.id } };
  const sellers = useLiveTable("sellers", byDeal);
  const priv = useLiveTable("deal_private", byDeal);
  const save = async (c: Record<string, unknown>) => {
    if (typeof c.state === "string") c.state = c.state.toUpperCase();
    const e = await patch("deals", "id", deal.id, c); await refetchDeals(); return e;
  };
  const team = (role: string) => people.filter((p) => p.role === role && p.is_active).map((p) => ({ value: p.id, label: p.full_name || p.email }));
  return (<>
    <section className="grid gap-3"><CardTitle>Key dates{admin && " and team"}</CardTitle><Fields readOnly={!admin} row={deal} onSave={save} fields={[...(admin ? DATES : DATES.slice(1)),
      { name: "assigned_dispo_id", label: "Dispo", type: "select", options: team("dispo") }, { name: "assigned_tc_id", label: "Transaction coordinator", type: "select", options: team("tc") }]} /></section>
    <section className="grid gap-3"><CardTitle>Seller</CardTitle>
      {sellers.rows?.map((s) => <Fields key={s.id} readOnly={!admin} row={s} fields={SELLER} onSave={async (c) => { const e = await patch("sellers", "id", s.id, c); await sellers.refetch(); return e; }} />)}
      {sellers.rows?.length === 0 && (admin ? <Fields always saveLabel="Add seller" row={{}} fields={SELLER} onSave={async (c) => {
        if (!c.full_name) return "Enter the seller's name";
        const { error } = await supabase().from("sellers").insert({ ...c, deal_id: deal.id } as Tables["sellers"]["Insert"]); await sellers.refetch(); return error?.message;
      }} /> : <p className="text-sm text-muted-foreground">No seller added.</p>)}
    </section>
    {admin && priv.rows?.[0] && <section className="grid gap-3"><CardTitle>Only you see this</CardTitle><Fields row={priv.rows[0]} fields={PRIVATE} onSave={async (c) => { const e = await patch("deal_private", "deal_id", deal.id, c); await priv.refetch(); return e; }} /></section>}
    <section className="grid gap-3"><CardTitle>Property</CardTitle><Fields readOnly={!admin} row={deal} fields={PROPERTY} onSave={save} /></section>
    {admin && <DeleteDeal onDelete={async () => {
      const { data: files } = await supabase().from("documents").select("storage_path").eq("deal_id", deal.id);
      const { error } = await supabase().from("deals").delete().eq("id", deal.id);
      if (error) return say(error.message, true);
      if (files?.length) await supabase().storage.from("deal-files").remove(files.map((f) => f.storage_path));
      setOpenId(undefined); await refetchDeals(); say("Deal deleted");
    }} />}
  </>);
}

function DeleteDeal({ onDelete }: { onDelete: () => Promise<void> }) {
  const [sure, setSure] = useState(false);
  return <div className="border-t pt-4">{sure
    ? <div className="flex flex-wrap items-center gap-2 text-sm">This removes the deal, its offers, checklist and files for good.<Button size="sm" className="bg-destructive" onClick={() => void onDelete()}>Delete for good</Button><Button size="sm" variant="ghost" onClick={() => setSure(false)}>Keep it</Button></div>
    : <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setSure(true)}>Delete deal</Button>}</div>;
}

function Numbers({ deal }: { deal: Row<"deals"> }) {
  const { me, finById, refetchDeals, refetchFin, settings } = useData();
  const admin = me.role === "admin";
  const f = finById.get(deal.id);
  const save = async (c: Record<string, unknown>) => { const e = await patch("deals", "id", deal.id, c); await refetchDeals(); return e; };
  const extra = deal.asset_class === "land" ? LAND : deal.asset_class === "sfr" ? [] : INCOME;
  return (<>
    {f ? <section className="grid gap-3"><CardTitle>Prices</CardTitle>
      <Fields readOnly={!admin} row={f} fields={PRICES} onSave={async (c) => { const e = await patch("deal_financials", "deal_id", deal.id, c); await refetchFin(); return e; }} />
      <dl className="grid grid-cols-2 gap-3 text-sm"><div><dt className="text-muted-foreground">Accepted buyer price</dt><dd className="tabular-nums">{money(f.accepted_buyer_price)}</dd></div>
        <div><dt className="text-muted-foreground">Projected spread</dt><dd className="font-semibold tabular-nums">{money(f.projected_spread)}</dd></div></dl></section>
      : <p className="text-sm text-muted-foreground">The contract price is hidden for your role.</p>}
    <section className="grid gap-3"><CardTitle>Value</CardTitle><Fields readOnly={!admin} row={deal} fields={[...VALUE, ...extra]} onSave={save} /></section>
    {admin && <Calculator deal={deal} pct={Number(settings?.max_all_in_pct ?? 65)} contract={f?.contract_price ?? null} />}
  </>);
}

function Calculator({ deal, pct, contract }: { deal: Row<"deals">; pct: number; contract: number | null }) {
  const [fee, setFee] = useState("10000");
  const [perAcre, setPerAcre] = useState("");
  const n = (s: string) => Number(s.replace(/[$,\s]/g, "")) || 0;
  const kind = deal.asset_class;
  let how: string, buyer: number | null = null;
  if (kind === "commercial" || (kind === "multifamily" && deal.noi != null)) {
    how = "NOI ÷ target cap rate"; if (deal.noi != null && deal.cap_rate) buyer = deal.noi / (deal.cap_rate / 100);
  } else if (kind === "land") {
    how = "Acreage × price per acre"; if (deal.acreage != null && n(perAcre)) buyer = deal.acreage * n(perAcre);
  } else {
    how = `ARV × ${pct}% − rehab`; if (deal.arv_or_value != null && deal.rehab_estimate != null) buyer = deal.arv_or_value * (pct / 100) - deal.rehab_estimate;
  }
  const max = buyer == null ? null : buyer - n(fee);
  const row = (k: string, v: string, strong = false) => <div className={cn("flex justify-between py-2", strong && "font-semibold")}><dt>{k}</dt><dd className="tabular-nums">{v}</dd></div>;
  return (
    <section className="grid gap-3 rounded-lg border bg-card p-4">
      <CardTitle>Offer calculator</CardTitle>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Your fee</span><Input inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} /></label>
        {kind === "land" && <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Comp price per acre</span><Input inputMode="decimal" value={perAcre} onChange={(e) => setPerAcre(e.target.value)} /></label>}
      </div>
      <dl className="divide-y text-sm">
        {row(`Buyer's highest price (${how})`, money(buyer))}{row("Less your fee", money(n(fee)))}{row("Your highest offer", money(max), true)}
        {max != null && contract != null && row(contract > max ? "Contract is over your highest offer by" : "Room under your highest offer", money(Math.abs(max - contract)))}
      </dl>
      {buyer == null && <p className="text-sm text-muted-foreground">Fill in {kind === "land" ? "acreage and price per acre" : how.startsWith("NOI") ? "NOI and cap rate" : "ARV and rehab"} to see the result.</p>}
    </section>
  );
}
