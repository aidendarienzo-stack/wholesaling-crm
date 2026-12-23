"use client";
import { Bell, LogOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ROLE_LABEL } from "@/lib/domain";
import { when } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { useLiveTable } from "@/lib/use-live-table";
import { cn } from "@/lib/utils";
import { Buyers } from "./buyers";
import { Closings } from "./closings";
import { DataProvider, Toast, useData, type Me } from "./data";
import { DealPanel } from "./deal-panel";
import { FollowUps, Pipeline } from "./pipeline";
import { Team } from "./team";
import { Button } from "./ui/button";

const VIEWS = { deals: ["Deals", Pipeline], followups: ["Follow-ups", FollowUps], buyers: ["Buyers", Buyers], closings: ["Closings", Closings], team: ["Settings", Team] } as const;
type View = keyof typeof VIEWS;
const NAV: Record<Me["role"], View[]> = {
  admin: ["deals", "followups", "buyers", "closings", "team"], dispo: ["deals", "buyers", "team"], tc: ["closings", "deals", "team"],
};

export function Crm({ profile }: { profile: Me }) {
  return <DataProvider me={profile}><Shell /></DataProvider>;
}

function Shell() {
  const { me, status, error, openId, deals } = useData();
  const nav = NAV[me.role];
  const [view, setView] = useState<View>(nav[0]!);
  useEffect(() => {
    const read = () => { const v = location.hash.slice(1) as View; if (NAV[me.role].includes(v)) setView(v); };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [me.role]);
  const Screen = VIEWS[view][1];
  const deal = deals?.find((d) => d.id === openId);
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b bg-card">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2">
          <p className="font-semibold">Wholesaling CRM</p>
          <nav className="order-last flex w-full gap-1 overflow-x-auto md:order-none md:w-auto">
            {nav.map((v) => <a key={v} href={`#${v}`} aria-current={v === view ? "page" : undefined}
              className={cn("whitespace-nowrap rounded-md px-3 py-2 text-sm", v === view ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted")}>{VIEWS[v][0]}</a>)}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <span role="status" className="flex items-center gap-2 text-sm"><span className={cn("size-2 rounded-full", status === "live" ? "bg-success" : "bg-muted-foreground")} />
              {status === "live" ? "Live" : status === "connecting" ? "Connecting…" : "Offline"}</span>
            <Notifications />
            <span className="hidden text-sm text-muted-foreground lg:inline">{me.full_name || me.email}, {ROLE_LABEL[me.role]}</span>
            <Button variant="ghost" size="sm" aria-label="Sign out" onClick={() => void supabase().auth.signOut()}><LogOut /></Button>
          </div>
        </div>
      </header>
      {error && <p role="alert" className="bg-destructive/10 px-4 py-2 text-sm text-destructive">Could not load deals: {error}</p>}
      <main className="p-4"><Screen /></main>
      {deal && <DealPanel key={deal.id} deal={deal} />}
      {!deal && <Toast />}
    </div>
  );
}

function Notifications() {
  const { me, setOpenId } = useData();
  const { rows, refetch } = useLiveTable("notifications", { filter: { column: "user_id", value: me.id }, orderBy: "created_at", newestFirst: true, limit: 100 });
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const unread = rows?.filter((n) => !n.read_at).length ?? 0;
  async function read(ids: string[]) {
    await supabase().from("notifications").update({ read_at: new Date().toISOString() }).in("id", ids);
    await refetch();
  }
  return (
    <div ref={box} className="relative" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <Button variant="ghost" size="sm" aria-expanded={open} aria-label={`Notifications, ${unread} unread`} onClick={() => setOpen(!open)}>
        <Bell />{unread > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">{unread}</span>}
      </Button>
      {open && (
        <div className="fixed inset-x-4 top-14 z-30 max-h-96 overflow-auto rounded-lg border bg-card p-2 shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-80">
          {unread > 0 && <Button size="sm" variant="ghost" onClick={() => void read(rows!.filter((n) => !n.read_at).map((n) => n.id))}>Mark all read</Button>}
          {!rows?.length && <p className="p-3 text-sm text-muted-foreground">Nothing yet. Handoffs, offers and EMD updates show up here.</p>}
          {rows?.slice(0, 50).map((n) => (
            <button key={n.id} className={cn("block w-full rounded-md p-3 text-left text-sm hover:bg-muted", !n.read_at && "font-medium")}
              onClick={() => { if (n.deal_id) setOpenId(n.deal_id); setOpen(false); void read([n.id]); }}>
              {n.body}<span className="block text-xs font-normal text-muted-foreground">{when(n.created_at)}</span>
            </button>))}
        </div>)}
    </div>
  );
}
