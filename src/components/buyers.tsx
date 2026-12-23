"use client";
import { Download, Plus, Upload } from "lucide-react";
import Papa from "papaparse";
import { useCallback, useEffect, useState } from "react";
import { downloadCsv, isoDay, money, pofFresh } from "@/lib/format";
import { supabase, type Row, type Tables } from "@/lib/supabase";
import { BUYER } from "./deal-fields";
import { Activity, buyerName, Pof, searchBuyers } from "./deal-tabs";
import { patch } from "./deal-panel";
import { useData } from "./data";
import { Fields } from "./fields";
import { Button } from "./ui/button";
import { Card, CardTitle } from "./ui/card";
import { Input, Select } from "./ui/input";

const PAGE = 50;
const ASSET_WORDS: [RegExp, string][] = [[/sfr|single|house|sfh|residential/i, "sfr"], [/multi|duplex|plex|apartment/i, "multifamily"], [/land|lot|acre/i, "land"], [/commercial|retail|office|industrial/i, "commercial"]];
const list = (v: unknown) => (Array.isArray(v) ? v : []).map(String);
/** Keeps buy boxes in the form that matching expects. */
function tidy(c: Record<string, unknown>): string | undefined {
  if ("target_states" in c) { c.target_states = list(c.target_states).map((s) => s.toUpperCase()); if (list(c.target_states).some((s) => s.length !== 2)) return "Use two-letter states, like FL, AL"; }
  if ("asset_classes" in c) {
    const got = list(c.asset_classes).map((a) => ASSET_WORDS.find(([r]) => r.test(a))?.[1]);
    if (got.includes(undefined)) return "Asset types can be sfr, multifamily, commercial or land";
    c.asset_classes = [...new Set(got)];
  }
  if ("source" in c && !c.source) c.source = "other";
}

export function Buyers() {
  const { say } = useData();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [state, setState] = useState<{ rows: Row<"buyers">[]; count: number }>();
  const [open, setOpen] = useState<Row<"buyers"> | "new">();
  const [importing, setImporting] = useState(false);
  const load = useCallback(async () => {
    const { data, count, error } = await searchBuyers(q).order("is_vip", { ascending: false }).order("created_at", { ascending: false }).order("id").range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) say(error.message, true); else setState({ rows: data, count: count ?? 0 });
  }, [q, page, say]);
  useEffect(() => { const t = setTimeout(() => void load(), 200); return () => clearTimeout(t); }, [load]);

  async function exportAll() {
    const all: Row<"buyers">[] = [];
    for (let i = 0; ; i += 1000) {
      const { data, error } = await searchBuyers(q).order("id").range(i, i + 999);
      if (error) return say(error.message, true);
      all.push(...data);
      if (data.length < 1000) break;
    }
    downloadCsv(`buyers-${isoDay(new Date())}.csv`, all.map(({ id: _i, pof_file_path: _p, ...b }) => b));
  }
  async function save(c: Record<string, unknown>) {
    const bad = tidy(c);
    if (bad) return bad;
    if ("pof_date" in c) c.pof_verified = pofFresh(c.pof_date as string | null);
    if (open === "new") {
      const { error } = await supabase().from("buyers").insert(c as Tables["buyers"]["Insert"]);
      if (error) return /buyer_has_a_name/.test(error.message) ? "Enter an LLC, member or contact name" : error.message;
      setOpen(undefined);
    } else if (open) {
      const e = await patch("buyers", "id", open.id, c);
      if (e) return e;
      setOpen({ ...open, ...c } as Row<"buyers">);
    }
    await load(); say("Buyer saved");
  }
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => setOpen("new")}><Plus />Add buyer</Button>
        <Input aria-label="Search buyers" placeholder="Search LLC, name, phone or email" className="h-9 w-64" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        <Button size="sm" variant="outline" onClick={() => setImporting(!importing)}><Upload />Import CSV</Button>
        <Button size="sm" variant="outline" disabled={!state?.count} onClick={() => void exportAll()}><Download />Export</Button>
        <span className="text-sm text-muted-foreground tabular-nums">{state && `${state.count.toLocaleString("en-US")} buyers`}</span>
      </div>
      {importing && <Import done={() => { setPage(0); void load(); }} />}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className={open ? "hidden lg:block" : "lg:col-span-2"}>
          <ul className="divide-y rounded-lg border bg-card">
            {state?.rows.map((b) => <li key={b.id}><button className="grid w-full gap-x-4 p-3 text-left text-sm hover:bg-muted sm:grid-cols-2" onClick={() => setOpen(b)}>
              <span><span className="font-medium">{buyerName(b)}{b.is_vip && " (VIP)"}</span><span className="block text-muted-foreground">{[b.contact_name, b.phone, b.email].filter(Boolean).join(" · ")}</span></span>
              <span><span className="block">{[b.target_states.join(", "), b.asset_classes.join(", "), b.max_price != null && `up to ${money(b.max_price)}`].filter(Boolean).join(" · ") || "No buy box"}</span><Pof buyer={b} /></span></button></li>)}
            {state?.rows.length === 0 && <li className="p-4 text-sm text-muted-foreground">{q ? "No buyers match." : "No buyers yet. Add one or import a CSV."}</li>}
          </ul>
          {state && state.count > PAGE && <div className="mt-3 flex items-center gap-3 text-sm"><Button size="sm" variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>Previous</Button>Page {page + 1} of {Math.ceil(state.count / PAGE)}<Button size="sm" variant="outline" disabled={(page + 1) * PAGE >= state.count} onClick={() => setPage(page + 1)}>Next</Button></div>}
        </div>
        {open && <Card className="grid gap-4"><div className="flex items-center justify-between"><CardTitle>{open === "new" ? "New buyer" : buyerName(open)}</CardTitle><Button size="sm" variant="ghost" onClick={() => setOpen(undefined)}>Close</Button></div>
          <Fields key={open === "new" ? "new" : open.id} always={open === "new"} saveLabel={open === "new" ? "Add buyer" : "Save changes"} row={open === "new" ? {} : open} fields={BUYER} onSave={save} />
          {open !== "new" && <><CardTitle>Activity</CardTitle><Activity key={open.id} buyerId={open.id} /></>}</Card>}
      </div>
    </div>
  );
}

const TARGETS: [string, string, RegExp][] = [
  ["entity_name", "LLC / company", /company|entity|llc|business|organi[sz]ation|^buyer(\s*name)?$/i], ["contact_name", "Contact name", /^(full |contact )?name$|contact/i], ["first", "First name", /first/i], ["last", "Last name", /last/i],
  ["managing_member", "Managing member", /member|manager|principal/i], ["phone", "Phone", /phone|mobile|cell/i], ["email", "Email", /e-?mail/i], ["target_states", "States", /state/i], ["target_counties", "Counties", /count(y|ies)/i],
  ["asset_classes", "Asset types", /asset|property.?type/i], ["min_price", "Lowest price", /min/i], ["max_price", "Highest price", /max|budget/i], ["tags", "Tags", /tag/i], ["notes", "Notes", /note|comment/i]];

function Import({ done }: { done: () => void }) {
  const [file, setFile] = useState<File>();
  const [cols, setCols] = useState<string[]>([]);
  const [map, setMap] = useState<Record<string, string>>({});
  const [source, setSource] = useState("other");
  const [msg, setMsg] = useState<string>();
  const [busy, setBusy] = useState(false);
  function choose(f: File) {
    setFile(f); setMsg(undefined);
    Papa.parse<string[]>(f, { preview: 1, complete: ({ data }) => {
      const heads = (data[0] ?? []).map((h) => h.replace(/^\ufeff/, "").trim()).filter(Boolean);
      const used = new Set<string>();
      setCols(heads);
      setMap(Object.fromEntries(TARGETS.map(([k, , re]) => { const h = heads.find((x) => !used.has(x) && re.test(x.replaceAll("_", " "))) ?? ""; used.add(h); return [k, h]; })));
    } });
  }
  function run() {
    if (!file) return;
    setBusy(true);
    let read = 0, added = 0, unnamed = 0, buf: Record<string, unknown>[] = [];
    const num = (s: string) => { const m = s.replace(/[$,\s]/g, "").match(/^(\d+(?:\.\d+)?)([km]?)$/i); return m ? Number(m[1]) * ({ k: 1e3, m: 1e6 }[m[2]!.toLowerCase()] ?? 1) : null; };
    const row = (r: Record<string, string>) => {
      const g = (k: string) => (map[k] && r[map[k]!]?.trim()) || null;
      const split = (k: string) => g(k)?.split(/[,;|]/).map((s) => s.trim()).filter(Boolean) ?? [];
      let min = num(g("min_price") ?? ""), max = num(g("max_price") ?? "");
      if (min != null && max != null && min > max) [min, max] = [max, min];
      return { entity_name: g("entity_name"), managing_member: g("managing_member"), contact_name: g("contact_name") ?? ([g("first"), g("last")].filter(Boolean).join(" ") || null), phone: g("phone"), email: g("email"),
        target_states: split("target_states").map((s) => s.toUpperCase()).filter((s) => s.length === 2), target_counties: split("target_counties").map((c) => c.replace(/\s+county$/i, "")),
        asset_classes: [...new Set(split("asset_classes").map((a) => ASSET_WORDS.find(([re]) => re.test(a))?.[1]).filter(Boolean))], min_price: min, max_price: max, tags: split("tags"), notes: g("notes"), source };
    };
    const flush = async (all: boolean) => {
      while (buf.length >= 500 || (all && buf.length)) {
        const { data, error } = await supabase().rpc("import_buyers", { p_rows: buf.splice(0, 500) });
        if (error) throw new Error(error.message);
        added += data ?? 0;
        setMsg(`Read ${read.toLocaleString("en-US")} rows, added ${added.toLocaleString("en-US")}…`);
      }
    };
    const end = (text: string) => { setMsg(text); setBusy(false); done(); };
    // Streams the file, so a 100k-row export does not have to fit in memory.
    Papa.parse<Record<string, string>>(file, {
      header: true, skipEmptyLines: "greedy", transformHeader: (h) => h.replace(/^\ufeff/, "").trim(), chunkSize: 512 * 1024,
      chunk: ({ data }, parser) => {
        parser.pause();
        for (const r of data) { read++; const b = row(r); if (b.entity_name || b.contact_name || b.managing_member) buf.push(b); else unnamed++; }
        flush(false).then(() => parser.resume(), (e: Error) => { buf = []; parser.abort(); end(`Stopped after adding ${added}: ${e.message}`); });
      },
      complete: ({ meta }) => { if (!meta.aborted) flush(true).then(() => end(`Done. Added ${added.toLocaleString("en-US")} of ${read.toLocaleString("en-US")}. Skipped ${(read - added - unnamed).toLocaleString("en-US")} duplicates and ${unnamed} rows with no name.`), (e: Error) => end(`Stopped after adding ${added}: ${e.message}`)); },
      error: (e) => end(e.message),
    });
  }
  return (
    <Card className="grid gap-4"><CardTitle>Import buyers</CardTitle>
      <input type="file" accept=".csv,text/csv" aria-label="CSV file" className="text-sm" onChange={(e) => e.target.files?.[0] && choose(e.target.files[0])} />
      {cols.length > 0 && <><p className="text-sm text-muted-foreground">Check that each field matches a column in your file.</p>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">{TARGETS.map(([k, label]) => <label key={k} className="grid gap-1 text-sm"><span className="text-muted-foreground">{label}</span><Select value={map[k]} onChange={(e) => setMap({ ...map, [k]: e.target.value })}><option value="">Skip</option>{cols.map((c) => <option key={c}>{c}</option>)}</Select></label>)}
          <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Source</span><Select value={source} onChange={(e) => setSource(e.target.value)}>{(BUYER.find((f) => f.name === "source")!.options as { value: string; label: string }[]).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></label></div>
        <div><Button size="sm" disabled={busy} onClick={run}>{busy ? "Importing…" : "Import"}</Button></div></>}
      {msg && <p role="status" className="text-sm">{msg}</p>}
    </Card>
  );
}
