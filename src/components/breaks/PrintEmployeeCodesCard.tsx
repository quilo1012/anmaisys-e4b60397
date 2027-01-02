import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { printElementAsDocument } from "@/lib/printDocument";
import { ALL_DEPARTMENTS, CODES_SHEET_CSS, codeRows, codesSheet, departmentsOf, type CodeFob, type CodePerson } from "@/lib/employeeCodesSheet";

/** Pick a department, print its people: name, TimeMoto user ID and FOB number, nothing else. */
export function PrintEmployeeCodesCard({ people, fobs, ready }: { people: CodePerson[]; fobs: CodeFob[]; ready: boolean }) {
  // Same query as TimeMotoIdsCard, so an ID saved there is on the next sheet.
  const ids = useQuery({
    queryKey: ["breaks_timemoto_ids"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("breaks_timemoto_ids");
      if (error) throw error;
      return new Map((data ?? []).map((r) => [r.employee_id, r.timemoto_user_id]));
    },
    retry: false,
  });
  const [department, setDepartment] = useState(ALL_DEPARTMENTS);
  const [printing, setPrinting] = useState(false);
  const departments = useMemo(() => departmentsOf(people), [people]);
  const rows = useMemo(() => codeRows(people, fobs, ids.data ?? new Map(), department), [people, fobs, ids.data, department]);

  const print = async () => {
    const label = department === ALL_DEPARTMENTS ? "All departments" : departments.find((d) => d.value === department)?.label ?? "";
    const title = `Employee codes: ${label}`;
    setPrinting(true);
    try {
      await printElementAsDocument(codesSheet(title, rows), title, { css: CODES_SHEET_CSS });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not print the list");
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><Printer className="h-4 w-4" /> Print employee list</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={department} onValueChange={setDepartment}>
            <SelectTrigger className="w-full sm:w-72" aria-label="Department to print"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_DEPARTMENTS}>All departments ({people.length})</SelectItem>
              {departments.map((d) => <SelectItem key={d.value} value={d.value}>{d.label} ({d.count})</SelectItem>)}
            </SelectContent>
          </Select>
          <Button type="button" disabled={!ready || !ids.isSuccess || rows.length === 0 || printing} onClick={() => void print()}>
            {printing ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Printer className="mr-1 h-4 w-4" />} Print list ({rows.length})
          </Button>
        </div>
        {ids.isError
          ? <p className="text-sm text-destructive">Could not read the user IDs, so the list cannot be printed. Reload the page to try again.</p>
          : <p className="text-sm text-muted-foreground">Name, user ID (TimeMoto) and FOB number. A dash means the person has none.</p>}
      </CardContent>
    </Card>
  );
}
