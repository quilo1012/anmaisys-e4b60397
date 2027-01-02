import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardPaste, IdCard, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { isTimeMotoId, matchPastedIds, parsePastedIds, type PersonName } from "@/lib/timemotoIds";

/**
 * Each employee's TimeMoto user ID (BLOCO 188, 19/12/2026).
 *
 * The kiosk takes either one: the TimeMoto ID typed in, or the person's FOB / My Badge code
 * (BLOCO 205; the server decides, `kiosk_person`). This card says which each person has.
 */
export function TimeMotoIdsCard({ people, withFob, canManage }: { people: PersonName[]; withFob: Set<string>; canManage: boolean }) {
  const qc = useQueryClient();
  const ids = useQuery({
    queryKey: ["breaks_timemoto_ids"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("breaks_timemoto_ids");
      if (error) throw error;
      return new Map((data ?? []).map((r) => [r.employee_id, r.timemoto_user_id]));
    },
    retry: false,
  });
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [paste, setPaste] = useState("");
  const [showPaste, setShowPaste] = useState(false);

  const save = useMutation({
    mutationFn: async (rows: { employee_id: string; id: string | null }[]) => {
      const failed: string[] = [];
      for (const r of rows) {
        const { error } = await supabase.rpc("breaks_set_timemoto_id", { p_employee: r.employee_id, p_id: r.id });
        if (error) failed.push(error.message);
      }
      return { done: rows.length - failed.length, failed };
    },
    onSuccess: ({ done, failed }) => {
      if (failed.length) toast.error(`${done} saved, ${failed.length} not: ${failed.slice(0, 3).join(" · ")}`);
      else toast.success(done === 1 ? "TimeMoto ID saved" : `${done} TimeMoto IDs saved`);
      setDraft({});
      qc.invalidateQueries({ queryKey: ["breaks_timemoto_ids"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const pasted = useMemo(() => {
    if (!paste.trim()) return null;
    const { rows, unreadable } = parsePastedIds(paste);
    return { ...matchPastedIds(rows, people), unreadable };
  }, [paste, people]);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return people.filter((p) => !q || p.full_name.toLowerCase().includes(q) || (ids.data?.get(p.id) ?? "").toLowerCase().includes(q));
  }, [people, search, ids.data]);

  if (ids.isError) return null; // BLOCO 188 not applied to this database yet.
  const withId = ids.data?.size ?? 0;

  return (
    <Card data-testid="timemoto-ids-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
          <span className="flex items-center gap-2"><IdCard className="h-4 w-4" /> TimeMoto user IDs</span>
          <span className="text-sm font-normal text-muted-foreground">{withId} of {people.length} people have one</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          At the kiosk, people tap <b>Type code</b> and type their TimeMoto user ID, or use their FOB or My Badge code. Both work.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or TimeMoto ID" className="h-9 pl-9" aria-label="Search TimeMoto IDs" />
          </div>
          {canManage && (
            <Button type="button" variant="outline" size="sm" onClick={() => setShowPaste((v) => !v)}>
              <ClipboardPaste className="mr-1 h-4 w-4" /> Paste the TimeMoto user list
            </Button>
          )}
        </div>

        {canManage && showPaste && (
          <div className="space-y-2 rounded-lg border p-3">
            <p className="text-sm">One person per line: the TimeMoto ID and the name, in either order (copied from TimeMoto or a spreadsheet).</p>
            <Textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={6} placeholder={"12\tRosana Cardozo\n13\tGustavo Braz"} className="font-mono text-sm" aria-label="Pasted TimeMoto user list" />
            {pasted && (
              <div className="space-y-1 text-sm">
                <p><b>{pasted.matched.length}</b> matched by name.
                  {pasted.unmatched.length > 0 && <> <b className="text-destructive">{pasted.unmatched.length}</b> match nobody ({pasted.unmatched.slice(0, 5).map((r) => r.name).join(", ")}{pasted.unmatched.length > 5 ? "…" : ""}).</>}
                  {pasted.ambiguous.length > 0 && <> <b className="text-amber-600">{pasted.ambiguous.length}</b> match more than one person — set those by hand.</>}
                  {pasted.unreadable.length > 0 && <> Lines {pasted.unreadable.slice(0, 8).join(", ")} could not be read.</>}
                </p>
                <Button type="button" size="sm" disabled={!pasted.matched.length || save.isPending}
                  onClick={() => save.mutate(pasted.matched.map((m) => ({ employee_id: m.employee_id, id: m.id })), { onSuccess: () => { setPaste(""); setShowPaste(false); } })}>
                  {save.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Save {pasted.matched.length} IDs
                </Button>
              </div>
            )}
          </div>
        )}

        <div className="max-h-[420px] overflow-auto rounded-lg border">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="sticky top-0 bg-muted/80 text-left text-xs uppercase text-muted-foreground">
              <tr><th className="p-2">Name</th><th className="p-2">TimeMoto ID</th><th className="p-2">Kiosk code today</th></tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const saved = ids.data?.get(p.id) ?? "";
                const value = draft[p.id] ?? saved;
                const changed = value.trim() !== saved;
                const valid = value.trim() === "" || isTimeMotoId(value);
                return (
                  <tr key={p.id} className="border-t">
                    <td className="p-2 font-medium">{p.full_name}</td>
                    <td className="p-2">
                      {canManage ? (
                        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (changed && valid) save.mutate([{ employee_id: p.id, id: value.trim() || null }]); }}>
                          <Input value={value} onChange={(e) => setDraft((d) => ({ ...d, [p.id]: e.target.value }))} inputMode="numeric" autoComplete="off"
                            className={`h-8 w-28 font-figure ${valid ? "" : "border-destructive"}`} aria-label={`TimeMoto ID of ${p.full_name}`} />
                          {changed && <Button type="submit" size="sm" className="h-8" disabled={!valid || save.isPending}>Save</Button>}
                        </form>
                      ) : <span className="font-figure">{saved || "—"}</span>}
                    </td>
                    <td className="p-2">
                      <span className="flex flex-wrap gap-1">
                        {withFob.has(p.id) && <Badge variant="secondary">FOB / badge</Badge>}
                        {saved && <Badge className="bg-sky-600 text-white hover:bg-sky-600">TimeMoto ID {saved}</Badge>}
                        {!withFob.has(p.id) && !saved && <Badge variant="outline" className="text-destructive">None yet</Badge>}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
