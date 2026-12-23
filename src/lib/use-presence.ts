"use client";
import { useEffect, useState } from "react";
import { supabase } from "./supabase";

/** Names of teammates who currently have this deal open. Used from Phase 2. */
export function usePresence(dealId: string, me: { id: string; name: string }) {
  const [others, setOthers] = useState<string[]>([]);
  const { id, name } = me;
  useEffect(() => {
    const ch = supabase().channel(`presence:deal:${dealId}`, { config: { presence: { key: id } } });
    ch.on("presence", { event: "sync" }, () => {
      const state = ch.presenceState<{ name: string }>();
      setOthers(Object.entries(state).filter(([k]) => k !== id).map(([, v]) => v[0]?.name ?? ""));
    }).subscribe((s) => { if (s === "SUBSCRIBED") void ch.track({ name }); });
    return () => { void supabase().removeChannel(ch); };
  }, [dealId, id, name]);
  return others;
}
