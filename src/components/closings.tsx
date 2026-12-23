"use client";
import { useState } from "react";
import { STAGE_LABEL } from "@/lib/domain";
import { countdown, isoDay, toDate, urgency, when, day } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useData } from "./data";
import { Button } from "./ui/button";
import { Card, CardTitle } from "./ui/card";

export function Closings() {
  const { deals, txById, setOpenId } = useData();
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const open = (deals ?? []).filter((d) => d.contracted_at && d.stage !== "dead" && d.stage !== "closed_funded");
  const items = open.flatMap((d) => [
    d.inspection_deadline && toDate(d.inspection_deadline).getTime() > Date.now() - 2 * 864e5 && { d, what: "Inspection ends", at: d.inspection_deadline },
    d.emd_due_at && ["pending", "wired"].includes(txById.get(d.id)?.emd_status ?? "") && { d, what: "EMD due", at: d.emd_due_at },
    d.closing_date && { d, what: "Closing", at: d.closing_date },
  ].filter((x) => !!x)).sort((a, b) => toDate(a.at).getTime() - toDate(b.at).getTime());
  const cells = Array.from({ length: 42 }, (_, i) => new Date(month.getFullYear(), month.getMonth(), 1 - month.getDay() + i));
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[26rem_1fr]">
      <Card className="p-0"><CardTitle className="p-4">Critical dates</CardTitle>
        {!items.length && <p className="px-4 pb-4 text-sm text-muted-foreground">No open deadlines. Dates show here once a deal is under contract.</p>}
        <ul className="divide-y border-t">{items.map((x) => <li key={x.d.id + x.what}><button className="flex w-full items-start justify-between gap-3 p-3 text-left text-sm hover:bg-muted" onClick={() => setOpenId(x.d.id)}>
          <span><span className="font-medium">{x.d.street_address}</span><span className="block text-muted-foreground">{x.what}, {x.at.length === 10 ? day(x.at) : when(x.at)}</span></span>
          <span className={cn("shrink-0 font-medium", urgency(x.at))}>{countdown(x.at)}</span></button></li>)}</ul></Card>
      <Card className="overflow-x-auto"><div className="mb-3 flex items-center justify-between"><CardTitle>Closings, {month.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</CardTitle>
        <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => shift(-1)}>Previous</Button><Button size="sm" variant="outline" onClick={() => shift(1)}>Next</Button></div></div>
        <div className="grid min-w-[560px] grid-cols-7 gap-px border bg-border text-sm">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="bg-card p-2 text-muted-foreground">{d}</div>)}
          {cells.map((c) => { const iso = isoDay(c); return <div key={iso} className={cn("min-h-20 bg-card p-1", c.getMonth() !== month.getMonth() && "bg-muted text-muted-foreground")}>
            <span className={cn("inline-block px-1 tabular-nums", iso === isoDay(new Date()) && "rounded bg-primary text-primary-foreground")}>{c.getDate()}</span>
            {(deals ?? []).filter((d) => d.closing_date === iso && d.contracted_at && d.stage !== "dead").map((d) => <button key={d.id} title={STAGE_LABEL[d.stage]} className="mt-1 block w-full truncate rounded bg-muted px-1 py-0.5 text-left hover:underline" onClick={() => setOpenId(d.id)}>{d.street_address}</button>)}</div>; })}
        </div></Card>
    </div>
  );
}
