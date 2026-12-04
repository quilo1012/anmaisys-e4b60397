import { useMemo, useState } from "react";
import { format } from "date-fns";
import { CalendarDays } from "lucide-react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { BackButton } from "@/components/BackButton";
import { WorkforceTabs } from "@/components/workforce/WorkforceTabs";
import { ModuleHeader } from "@/components/ui/ModuleHeader";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AddEmployeeDialog } from "@/components/workforce/AddEmployeeDialog";
import { DepartmentHeadcount } from "@/components/workforce/DepartmentHeadcount";
import { EmployeeDetailPanel } from "@/components/workforce/EmployeeDetailPanel";
import { EmployeeMovementCalendar } from "@/components/workforce/EmployeeMovementCalendar";
import { ReadFailed } from "@/components/workforce/ReadFailed";
import { PeopleTable } from "@/components/workforce/PeopleTable";
import { useEmployees, useEmployeeSupervisors, useShiftPatterns } from "@/hooks/useWorkforce";
import { useRole } from "@/hooks/useRole";

/** Day and Night read at a glance; the weekend crews are quieter on purpose. */
const SHIFT_BADGE: Record<string, string> = {
  Day: "border-warning/40 bg-warning/10 text-2xs text-warning-strong",
  Night: "border-primary/40 bg-primary/10 text-2xs text-primary",
  Weekend: "border-border bg-muted text-2xs text-muted-foreground",
  "Warehouse Day": "border-warning/40 bg-warning/10 text-2xs text-warning-strong",
  "Warehouse Weekend": "border-border bg-muted text-2xs text-muted-foreground",
};

/**
 * The employee records: who is on the books, and who has left.
 *
 * This was the People and Left tabs of the Workforce screen, which was retired
 * because everything else on it had been rebuilt elsewhere. These two had not — this
 * is still the only place an employee can be added, or a department, rota or leaving
 * date corrected, and the board, Leave and Finance Close all read what is set here.
 */
export default function PeoplePage() {
  const { data: supervisorTable } = useEmployeeSupervisors();
  const { data: employees, isLoading, isError: employeesErr, refetch: refetchEmployees } = useEmployees();
  const { data: patterns, isError: patternsErr, isLoading: patternsLoading, refetch: refetchPatterns } = useShiftPatterns();
  const { can } = useRole();
  const canEdit = can("employees.manage") || can("workforce.manage");
  const [detailId, setDetailId] = useState<string | null>(null);

  const patternById = useMemo(
    () => new Map((patterns ?? []).map((p) => [p.id, p])),
    [patterns],
  );

  const rows = useMemo(
    () =>
      (employees ?? []).map((e) => ({
        ...e,
        pattern: e.shift_pattern_id ? patternById.get(e.shift_pattern_id) ?? null : null,
        overtime: null,
      })),
    [employees, patternById],
  );

  const onTheList = useMemo(() => rows.filter((r) => r.active), [rows]);
  const leavers = useMemo(
    () =>
      rows
        .filter((r) => !r.active)
        .sort((a, b) => (b.left_on ?? "").localeCompare(a.left_on ?? "")),
    [rows],
  );

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <BackButton />
        <WorkforceTabs />

        <ModuleHeader
          title="Employee"
          description="Employee Records & Information"
        />

        <Tabs defaultValue="people" className="space-y-4">
          <TabsList className="max-w-full flex-wrap justify-start">
            <TabsTrigger value="people">On the books ({onTheList.length})</TabsTrigger>
            <TabsTrigger value="calendar" className="gap-1.5">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden /> Starters & leavers
            </TabsTrigger>
            <TabsTrigger value="leavers">Left ({leavers.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="people" className="space-y-4">
            {employeesErr || patternsErr ? (
              <ReadFailed what="The employee record" onRetry={() => { refetchEmployees(); refetchPatterns(); }} />
            ) : isLoading || patternsLoading ? (
              <Skeleton className="h-96" />
            ) : (
              <>
                <DepartmentHeadcount people={rows} canEdit={canEdit} />
                <PeopleTable
                  leftCount={leavers.length}
                  people={onTheList}
                  supervisors={supervisorTable ?? null}
                  onOpen={setDetailId}
                  actions={canEdit ? <AddEmployeeDialog /> : undefined}
                />
              </>
            )}
          </TabsContent>

          <TabsContent value="calendar">
            {employeesErr ? (
              <ReadFailed what="The employee record" onRetry={() => { refetchEmployees(); }} />
            ) : isLoading ? (
              <Skeleton className="h-96" />
            ) : (
              <EmployeeMovementCalendar people={rows} onOpen={setDetailId} />
            )}
          </TabsContent>

          <TabsContent value="leavers">
            {/* Kept, not deleted: they hold attendance and an overtime balance that a
                deletion would take with them. Apart from the active list, because a
                leaver beside it reads as somebody who might be in tomorrow. */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Left the company ({leavers.length})</CardTitle>
                <CardDescription>
                  Not counted in headcount and not on the board. Still counted in the monthly
                  summary for the days they worked, and their overtime balance is still theirs.
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Shift</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead>Left on</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {leavers.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center text-muted-foreground">
                          Nobody has left
                        </TableCell>
                      </TableRow>
                    )}
                    {leavers.map((r) => (
                      <TableRow key={r.id} className="cursor-pointer" onClick={() => setDetailId(r.id)}>
                        <TableCell className="font-medium">{r.full_name}</TableCell>
                        <TableCell>
                          {r.shift_group ? (
                            <Badge variant="outline" className={SHIFT_BADGE[r.shift_group] ?? "text-2xs"}>
                              {r.shift_group}
                            </Badge>
                          ) : (
                            <span className="text-2xs text-muted-foreground">not recorded</span>
                          )}
                        </TableCell>
                        <TableCell className={r.department ? "" : "text-muted-foreground"}>
                          {r.department ?? "to confirm"}
                        </TableCell>
                        <TableCell className="font-figure text-xs">
                          {r.left_on
                            ? format(new Date(`${r.left_on}T12:00:00`), "dd/MM/yyyy")
                            : <span className="font-sans text-muted-foreground">no date recorded</span>}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      <EmployeeDetailPanel
        employee={(employees ?? []).find((e) => e.id === detailId) ?? null}
        open={!!detailId}
        onOpenChange={(v) => !v && setDetailId(null)}
        canEdit={canEdit}
      />
    </DashboardLayout>
  );
}
