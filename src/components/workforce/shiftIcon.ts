import { Moon, Sun } from "lucide-react";
import type { OvertimeShift } from "@/lib/overtimeShifts";

/** The sun and the moon the overtime screens put beside Day and Night. */
export const SHIFT_ICON: Record<OvertimeShift, typeof Sun> = { Day: Sun, Night: Moon };
