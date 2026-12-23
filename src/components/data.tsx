"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { STAGE_LABEL } from "@/lib/domain";
import { supabase, type Enum, type Row } from "@/lib/supabase";
import { useLiveTable, type LiveStatus } from "@/lib/use-live-table";
import { cn } from "@/lib/utils";

export type Me = Row<"profiles"> & { role: Enum<"team_role"> };
export type Stage = Enum<"deal_stage">;

function useStore(me: Me) {
  const deals = useLiveTable("deals", { orderBy: "created_at", newestFirst: true });
  const fin = useLiveTable("deal_financials");
  const tx = useLiveTable("tc_transactions");
  const settings = useLiveTable("team_settings");
  const [people, setPeople] = useState<Row<"profiles">[]>([]);
  const [openId, setOpenId] = useState<string>();
  const [toast, setToast] = useState<{ text: string; bad: boolean }>();

  const loadPeople = useCallback(async () => {
    const { data } = await supabase().from("profiles").select("*").order("full_name");
    if (data) setPeople(data);
  }, []);
  useEffect(() => { void loadPeople(); }, [loadPeople]);
  const say = useCallback((text: string, bad = false) => setToast({ text, bad }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(undefined), toast.bad ? 9000 : 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const shared = settings.rows?.[0]?.dispo_can_see_contract_price;
  const refetchFin = fin.refetch;
  useEffect(() => { void refetchFin(); }, [shared, refetchFin]); // the switch changes who may read prices

  const refetchDeals = deals.refetch;
  const move = useCallback(async (id: string, stage: Stage, reason?: Enum<"dead_reason">) => {
    const { error } = await supabase().rpc("move_deal_stage", { p_deal: id, p_stage: stage, p_dead_reason: reason });
    say(error ? error.message : `Moved to ${STAGE_LABEL[stage]}`, Boolean(error));
    await refetchDeals();
    return !error;
  }, [refetchDeals, say]);

  const finById = useMemo(() => new Map(fin.rows?.map((f) => [f.deal_id, f])), [fin.rows]);
  const txById = useMemo(() => new Map(tx.rows?.map((t) => [t.deal_id, t])), [tx.rows]);
  const name = (id: string | null | undefined) => people.find((p) => p.id === id)?.full_name || people.find((p) => p.id === id)?.email || "Someone";
  const status: LiveStatus = deals.status;
  return { me, deals: deals.rows, error: deals.error, refetchDeals, refetchFin, finById, txById, settings: settings.rows?.[0], refetchSettings: settings.refetch,
    people, loadPeople, name, openId, setOpenId, toast, say, move, status };
}
const Ctx = createContext<ReturnType<typeof useStore> | null>(null);
export function DataProvider({ me, children }: { me: Me; children: ReactNode }) {
  return <Ctx.Provider value={useStore(me)}>{children}</Ctx.Provider>;
}
export function useData() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useData needs DataProvider");
  return v;
}

/** Also rendered inside the deal dialog, because a modal dialog covers everything outside it. */
export function Toast() {
  const { toast } = useData();
  return toast ? <p role="alert" className={cn("fixed bottom-4 left-1/2 z-50 w-max max-w-[92vw] -translate-x-1/2 rounded-md border bg-card px-4 py-3 text-sm shadow-lg", toast.bad && "border-destructive text-destructive")}>{toast.text}</p> : null;
}
