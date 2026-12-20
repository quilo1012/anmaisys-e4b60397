import type { MyShift } from "@/lib/myAttendance";

/** "Good morning" / "Good afternoon" / "Good evening", by the factory's clock (London). */
export function greetingFor(now: Date): string {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Europe/London" }).format(now));
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 18) return "Good afternoon";
  return "Good evening";
}

/** The next day the person is due in: a rota day, overtime or training, today first. */
export function nextWorkingShift(shifts: MyShift[]): MyShift | null {
  return shifts.find((s) => s.kind === "scheduled" || s.kind === "overtime" || s.kind === "training") ?? null;
}
