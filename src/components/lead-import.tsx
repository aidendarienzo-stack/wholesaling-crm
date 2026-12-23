"use client";
import Papa from "papaparse";
import { useMemo, useState } from "react";
import { STAGE_LABEL } from "@/lib/domain";
import { duplicateFinder, guessMapping, guessStage, IMPORT_STAGES, TARGETS, text, toLead, type Cell, type Known, type Lead, type Mapping, type Sheet, type StageChoice } from "@/lib/lead-import";
import { supabase } from "@/lib/supabase";
import { useData } from "./data";
import { Button } from "./ui/button";
import { Card, CardTitle } from "./ui/card";
import { Select } from "./ui/input";

const BATCH = 200;
const n = (x: number) => x.toLocaleString("en-US");

function toSheet(name: string, grid: Cell[][]): Sheet {
  const [head = [], ...rows] = grid;
  return { name, heads: head.map((h) => text(h).replace(/^\ufeff/, "")), rows: rows.filter((r) => r.some((c) => text(c))) };
}
async function readFile(f: File): Promise<Sheet[]> {
  if (/\.xlsx$/i.test(f.name)) {
    const { default: read } = await import("read-excel-file/browser");
    return (await read(f)).map((s) => toSheet(s.sheet, s.data as Cell[][]));
  }
  if (/\.xls$/i.test(f.name)) throw new Error("Save this file as .xlsx or .csv first");
  return new Promise((ok, no) => Papa.parse<string[]>(f, { skipEmptyLines: "greedy", complete: ({ data }) => ok([toSheet(f.name, data)]), error: no }));
}

/** Adds one batch. If any part fails, the whole batch is taken back out so a retry is clean. */
async function save(batch: Lead[]) {
  const db = supabase();
  const { error } = await db.from("deals").insert(batch.map((l) => l.deal));
  if (error) throw new Error(error.message);
  const sellers = batch.flatMap((l) => l.seller ?? []);
  const asking = batch.flatMap((l) => (l.asking == null ? [] : { deal_id: l.deal.id, asking_price: l.asking }));
  const rest = await Promise.all([
    sellers.length ? db.from("sellers").insert(sellers) : null,
    asking.length ? db.from("deal_financials").upsert(asking) : null,
    db.from("deal_private").upsert(batch.map((l) => l.priv))]);
  const bad = rest.find((r) => r?.error)?.error;
  if (!bad) return;
  // In small groups, because the ids travel in the web address.
  for (let i = 0; i < batch.length; i += 50) {
    const undo = await db.from("deals").delete().in("id", batch.slice(i, i + 50).map((l) => l.deal.id));
    if (undo.error) throw new Error(`${bad.message}. Some leads in the last batch may be missing their seller or notes`);
  }
  throw new Error(bad.message);
}

async function known(): Promise<Known[]> {
  const out: Known[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await supabase().from("deals").select("street_address, city, zip, sellers(phone)").order("id").range(i, i + 999)
      .overrideTypes<{ street_address: string; city: string | null; zip: string | null; sellers: { phone: string | null }[] }[], { merge: false }>();
    if (error) throw new Error(error.message);
    for (const d of data) for (const s of d.sellers.length ? d.sellers : [{ phone: null }]) out.push({ address: d.street_address, city: d.city, zip: d.zip, phone: s.phone });
    if (data.length < 1000) return out;
  }
}

export function LeadImport({ done }: { done: () => void }) {
  const { refetchDeals, refetchFin } = useData();
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [at, setAt] = useState(0);
  const [map, setMap] = useState<Mapping>();
  const [picked, setPicked] = useState<Record<string, StageChoice>>({});
  const [msg, setMsg] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState(false);
  const sheet = sheets[at];

  const stages = useMemo(() => {
    const c = new Map<string, number>();
    const i = sheet && map?.stage ? sheet.heads.indexOf(map.stage) : -1;
    if (i >= 0) for (const r of sheet!.rows) c.set(text(r[i]), (c.get(text(r[i])) ?? 0) + 1);
    return [...c];
  }, [sheet, map?.stage]);
  const choice = (s: string) => picked[s] ?? guessStage(s);
  const total = sheet ? sheet.rows.length - stages.reduce((t, [s, c]) => t + (choice(s) === "skip" ? c : 0), 0) : 0;
  const ready = Boolean(map?.street_address) && stages.length <= 30;

  function open(all: Sheet[], i: number) { setAt(i); setMap(guessMapping(all[i]!.heads)); setPicked({}); setFinished(false); }
  async function choose(f: File) {
    setMsg("Reading the file…"); setSheets([]); setMap(undefined);
    try {
      const all = (await readFile(f)).filter((s) => s.rows.length && guessMapping(s.heads).street_address);
      if (!all.length) return setMsg("No leads found. The first row needs column names, including an address column.");
      setSheets(all); open(all, all.reduce((best, s, i) => (s.rows.length > all[best]!.rows.length ? i : best), 0)); setMsg(undefined);
    } catch (e) { setMsg(`Could not read that file: ${(e as Error).message}`); }
  }
  async function run() {
    if (!sheet || !map) return;
    setBusy(true); setMsg("Checking for leads you already have…");
    let added = 0;
    const repeats: string[] = [];
    try {
      const isDuplicate = duplicateFinder(await known());
      const rules = Object.fromEntries(stages.map(([s]) => [s, choice(s)]));
      const leads = sheet.rows.flatMap((r) => toLead(sheet, r, map, rules) ?? []).filter((l) => {
        const hit = isDuplicate({ address: l.deal.street_address, city: l.deal.city, zip: l.deal.zip, phone: l.seller?.phone });
        if (hit) repeats.push(l.deal.street_address);
        return !hit;
      });
      for (let i = 0; i < leads.length; i += BATCH) {
        const batch = leads.slice(i, i + BATCH);
        await save(batch);
        added += batch.length;
        setMsg(`Added ${n(added)} of ${n(leads.length)}…`);
      }
      setMsg(`Done. Added ${n(added)} leads.${repeats.length ? ` Skipped ${n(repeats.length)} already in the CRM: ${repeats.slice(0, 5).join("; ")}${repeats.length > 5 ? "…" : ""}` : ""}`);
      setFinished(true);
    } catch (e) {
      setMsg(`Stopped after adding ${n(added)}: ${(e as Error).message}. Import the file again to continue; leads already added are skipped.`);
    }
    await Promise.all([refetchDeals(), refetchFin()]);
    setBusy(false);
  }
  return (
    <Card className="grid gap-4">
      <div className="flex items-center justify-between"><CardTitle>Import leads</CardTitle><Button size="sm" variant="ghost" disabled={busy} onClick={done}>Close</Button></div>
      <input type="file" accept=".xlsx,.csv,text/csv" aria-label="Lead file, Excel or CSV" className="text-sm" disabled={busy} onChange={(e) => e.target.files?.[0] && void choose(e.target.files[0])} />
      {sheet && map && !finished && <>
        {sheets.length > 1 && <label className="grid max-w-xs gap-1 text-sm"><span className="text-muted-foreground">Sheet</span><Select disabled={busy} value={at} onChange={(e) => open(sheets, Number(e.target.value))}>{sheets.map((s, i) => <option key={s.name} value={i}>{s.name} ({n(s.rows.length)})</option>)}</Select></label>}
        <p className="text-sm text-muted-foreground">Check that each field matches a column in your file. Columns without a match are kept in the lead&apos;s private notes.</p>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">{TARGETS.map(([k, label]) => <label key={k} className="grid gap-1 text-sm"><span className="text-muted-foreground">{label}</span><Select disabled={busy} value={map[k]} onChange={(e) => setMap({ ...map, [k]: e.target.value })}><option value="">None</option>{sheet.heads.filter(Boolean).map((c) => <option key={c}>{c}</option>)}</Select></label>)}</div>
        {stages.length > 30 ? <p className="text-sm text-destructive">The stage column has too many different values. Pick another column or None.</p> : stages.length > 0 && <>
          <p className="text-sm text-muted-foreground">Choose where each stage goes. Signed deals start before Under contract, because that stage needs a price, dates and the PSA first.</p>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">{stages.map(([s, c]) => <label key={s} className="grid gap-1 text-sm"><span className="text-muted-foreground">{s || "No stage"} ({n(c)})</span><Select disabled={busy} value={choice(s)} onChange={(e) => setPicked({ ...picked, [s]: e.target.value as StageChoice })}>{IMPORT_STAGES.map((x) => <option key={x} value={x}>{STAGE_LABEL[x]}</option>)}<option value="skip">Do not import</option></Select></label>)}</div></>}
        <div><Button size="sm" disabled={busy || !ready || !total} onClick={() => void run()}>{busy ? "Importing…" : `Import ${n(total)} leads`}</Button></div></>}
      {msg && <p role="status" className="text-sm">{msg}</p>}
    </Card>
  );
}
