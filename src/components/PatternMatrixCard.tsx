/**
 * A matriz de padrões — linhas × (dia da semana, turno) — num sítio só.
 *
 * Nasceu dentro do `HeatmapSection` da página de Downtime. Quando o armazém
 * quis a mesma tabela, a escolha era copiar 130 linhas de marcação ou levantá-la
 * daqui: o mesmo erro que o comentário do `computeHeatmap` já descreve, duas
 * fontes para uma tabela e só uma delas é que alguém se lembraria de corrigir.
 *
 * A agregação continua a ser o `computeHeatmap`; isto é só a tabela.
 */
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DAYS, SHIFTS, londonAllParts, type Cell, type CellStop, type HeatmapResult, type Shift } from "@/lib/downtimeHeatmap";
import { isMostlyUnresumed } from "@/lib/downtimeAttribution";
import { formatMinutes } from "@/lib/formatDuration";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

function cellColor(minutes: number, max: number): string {
  if (minutes <= 0) return "bg-background";
  const pct = max > 0 ? minutes / max : 0;
  if (pct < 0.15) return "bg-success/15 text-success-strong";
  if (pct < 0.35) return "bg-warning/20 text-warning-strong";
  if (pct < 0.65) return "bg-warning/40 text-warning-strong";
  return "bg-destructive/70 text-destructive-foreground";
}

const EMPTY_CELL: Cell = { minutes: 0, count: 0, systemMinutes: 0 };

/**
 * A data de calendário (dd/MM) por baixo de cada coluna — só quando o intervalo
 * apanha aquele dia da semana exactamente uma vez, ou seja, numa semana só.
 */
function useWeekdayDates(fromMs: number, toMs: number): (string | null)[] {
  return useMemo(() => {
    const byIdx = new Map<number, Set<string>>();
    const startP = londonAllParts(new Date(fromMs));
    const endP = londonAllParts(new Date(toMs));
    const endNum = endP.year * 10000 + endP.month * 100 + endP.day;
    let y = startP.year, mo = startP.month, d = startP.day;
    for (let guard = 0; guard < 400; guard++) {
      const cur = new Date(Date.UTC(y, mo - 1, d));
      const cy = cur.getUTCFullYear(), cmo = cur.getUTCMonth() + 1, cd = cur.getUTCDate();
      if (cy * 10000 + cmo * 100 + cd > endNum) break;
      const dayIdx = (cur.getUTCDay() + 6) % 7;
      const label = `${String(cd).padStart(2, "0")}/${String(cmo).padStart(2, "0")}`;
      const s = byIdx.get(dayIdx) ?? new Set<string>(); s.add(label); byIdx.set(dayIdx, s);
      const next = new Date(Date.UTC(cy, cmo - 1, cd + 1));
      y = next.getUTCFullYear(); mo = next.getUTCMonth() + 1; d = next.getUTCDate();
    }
    const out: (string | null)[] = [];
    for (let i = 0; i < 7; i++) { const s = byIdx.get(i); out[i] = s && s.size === 1 ? [...s][0] : null; }
    return out;
  }, [fromMs, toMs]);
}

const londonTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });
const londonDay = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "2-digit", month: "2-digit" });

/** "Mon 07/12 06:10–11:27", with the end's day too when it is another day; "still open" without an end. */
function stopSpan(stop: CellStop): string {
  const from = `${londonDay.format(stop.startedAt)} ${londonTime.format(stop.startedAt)}`;
  if (stop.endedAt === null) return `${from}, still open`;
  const sameDay = londonDay.format(stop.startedAt) === londonDay.format(stop.endedAt);
  return `${from}–${sameDay ? "" : `${londonDay.format(stop.endedAt)} `}${londonTime.format(stop.endedAt)}`;
}

const MAX_REASONS = 4;
const MAX_STOPS = 6;

/**
 * Why a cell is the colour it is: its stops grouped by reason, then the longest
 * ones with their times. Read from the same stops the cell's minutes came from
 * (`Cell.stops`), so the detail cannot disagree with the number it explains.
 */
function CellDetail({ heading, cell, formatCell, countNoun, showUnresumed }: {
  heading: string;
  cell: Cell;
  formatCell: (minutes: number) => string;
  countNoun: string;
  showUnresumed: boolean;
}) {
  const stops = useMemo(() => cell.stops ?? [], [cell.stops]);
  const reasons = useMemo(() => {
    const by = new Map<string, { minutes: number; n: number }>();
    for (const s of stops) {
      const key = s.reason?.trim() || "No reason recorded";
      const r = by.get(key) ?? { minutes: 0, n: 0 };
      r.minutes += s.minutes; r.n += 1;
      by.set(key, r);
    }
    return Array.from(by, ([reason, v]) => ({ reason, ...v })).sort((a, b) => b.minutes - a.minutes);
  }, [stops]);
  const top = Math.max(1, ...reasons.map((r) => r.minutes));
  const overlap = stops.reduce((n, s) => n + s.minutes, 0) > cell.minutes;

  return (
    <div className="space-y-3 text-sm">
      <div>
        <p className="font-semibold">{heading}</p>
        <p className="text-muted-foreground">
          <span className="font-semibold tabular-nums text-foreground">{formatCell(cell.minutes)}</span> down
          {" "}across {stops.length} {stops.length === 1 ? countNoun.replace(/s$/, "") : countNoun}
        </p>
        {showUnresumed && cell.systemMinutes > 0 && (
          <p className="mt-1 text-xs text-warning-strong">
            {formatCell(cell.systemMinutes)} of it was closed at a shift boundary, not resumed by anyone,
            so the real stoppage may have been shorter.
          </p>
        )}
      </div>

      {reasons.length > 0 && (
        <section aria-label="By reason" className="space-y-1.5">
          <h4 className="text-xs font-medium text-muted-foreground">By reason</h4>
          <ul className="space-y-1.5">
            {reasons.slice(0, MAX_REASONS).map((r) => (
              <li key={r.reason}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="line-clamp-2 min-w-0 break-words" title={r.reason}>{r.reason}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {formatCell(r.minutes)}{r.n > 1 && <> ({r.n}×)</>}
                  </span>
                </div>
                <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div className="h-full rounded-full bg-destructive/70" style={{ width: `${(r.minutes / top) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
          {reasons.length > MAX_REASONS && (
            <p className="text-xs text-muted-foreground">and {reasons.length - MAX_REASONS} more reasons</p>
          )}
        </section>
      )}

      {stops.length > 0 && (
        <section aria-label="Longest" className="space-y-1.5 border-t pt-2">
          <h4 className="text-xs font-medium text-muted-foreground">Longest</h4>
          <ul className="space-y-2">
            {stops.slice(0, MAX_STOPS).map((s) => (
              <li key={s.id} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="line-clamp-2 break-words font-medium" title={s.reason ?? undefined}>{s.reason?.trim() || "No reason recorded"}</p>
                  <p className="text-xs text-muted-foreground">
                    {[stopSpan(s), s.machine, s.notes].filter(Boolean).join(", ")}
                  </p>
                  {showUnresumed && s.unresumed && (
                    <p className="text-xs text-warning-strong">Closed at a shift boundary</p>
                  )}
                </div>
                <span className="shrink-0 font-semibold tabular-nums">{formatCell(s.minutes)}</span>
              </li>
            ))}
          </ul>
          {stops.length > MAX_STOPS && (
            <p className="text-xs text-muted-foreground">and {stops.length - MAX_STOPS} more</p>
          )}
        </section>
      )}

      {overlap && (
        <p className="text-xs text-muted-foreground">
          Some of these overlapped, so they add up to more than the cell, which counts that time once.
        </p>
      )}
    </div>
  );
}

/**
 * Which cell's detail is open. Mouse: opens on hover after a short pause and stays
 * open while the pointer is on the cell or the card. Touch and keyboard: a tap or
 * Enter toggles it, Escape closes it.
 */
function useHoverDetail() {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number) => { clearTimeout(timer.current); timer.current = setTimeout(fn, ms); };
  useEffect(() => () => clearTimeout(timer.current), []);
  return {
    openKey,
    setOpen: (key: string, open: boolean) => { clearTimeout(timer.current); setOpenKey(open ? key : null); },
    enter: (key: string, e: React.PointerEvent) => { if (e.pointerType === "mouse") later(() => setOpenKey(key), 150); },
    leave: (e: React.PointerEvent) => { if (e.pointerType === "mouse") later(() => setOpenKey(null), 150); },
    stay: () => clearTimeout(timer.current),
  };
}

export interface PatternMatrixCardProps {
  title: ReactNode;
  description: ReactNode;
  heatmap: HeatmapResult;
  fromMs: number;
  toMs: number;
  shiftFilter: "all" | Shift;
  /** Cabeçalho da primeira coluna. */
  rowHeader?: string;
  /** O que escrever na fila que ficou sem nome. */
  emptyRowLabel?: string;
  /** A frase da tabela vazia. */
  emptyMessage?: string;
  /**
   * Marcar com † as células que são sobretudo tempo que ninguém retomou.
   *
   * Faz sentido na manutenção, onde o fecho de turno carimba 06:00 em cada ordem
   * ainda aberta. Não faz no armazém: lá quem fecha é o poll, no minuto em que a
   * linha voltou a andar, e isso é uma medição.
   */
  showUnresumed?: boolean;
  /** Como se chama uma ocorrência, no tooltip da célula. */
  countNoun?: string;
  /**
   * Como se escreve uma duração numa célula.
   *
   * A manutenção usa "Xh Ym" porque as suas paragens contam-se em horas. O
   * armazém não: as esperas ficam quase todas abaixo da hora, e catorze colunas
   * de "0h 12m" são o ruído que o `formatDurationCompact` existe para evitar.
   */
  formatCell?: (minutes: number) => string;
  /** O que a legenda diz sobre o †. */
  unresumedLegend?: string;
  /** A frase que o tooltip acrescenta quando a célula tem minutos marcados. */
  unresumedNote?: (formatted: string) => string;
  /** Rodapé, por baixo da tabela. */
  footer?: ReactNode;
}

export function PatternMatrixCard({
  title,
  description,
  heatmap,
  fromMs,
  toMs,
  shiftFilter,
  rowHeader = "Line",
  emptyRowLabel = "(line removed)",
  emptyMessage = "No downtime recorded in the selected range.",
  showUnresumed = true,
  countNoun = "events",
  formatCell = formatMinutes,
  unresumedLegend = "† auto-closed",
  unresumedNote = (t) => ` — ${t} of it auto-closed at a shift boundary, not resumed by anyone`,
  footer,
}: PatternMatrixCardProps) {
  const { matrix, lines, lineTotals, dayShiftTotals, grandMax, grandTotalMinutes } = heatmap;
  const dayDates = useWeekdayDates(fromMs, toMs);
  const visibleShifts = (shiftFilter === "all" ? SHIFTS : [shiftFilter]) as readonly Shift[];
  const detail = useHoverDetail();
  const dagger = (cell: Cell | undefined) =>
    showUnresumed && isMostlyUnresumed(cell)
      ? <span className="ml-0.5 align-super text-2xs opacity-70">†</span>
      : null;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
          <div className="flex items-center gap-2 text-2xs uppercase tracking-wider text-muted-foreground">
            <span>Less</span>
            <span className="h-3 w-5 rounded-sm bg-success/15 ring-1 ring-inset ring-border" />
            <span className="h-3 w-5 rounded-sm bg-warning/20" />
            <span className="h-3 w-5 rounded-sm bg-warning/40" />
            <span className="h-3 w-5 rounded-sm bg-destructive/70" />
            <span>More</span>
            {showUnresumed && (
              <span className="ml-2 border-l border-border pl-2 normal-case tracking-normal">{unresumedLegend}</span>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-xs border-separate border-spacing-1 min-w-[820px]">
          <thead>
            <tr>
              <th className="text-left p-2 sticky left-0 bg-card z-10">{rowHeader}</th>
              {DAYS.map((d, di) => (
                <th key={d} colSpan={visibleShifts.length} className="text-center px-1 pt-1 pb-0 border-b border-border/60">
                  <div className="font-semibold text-foreground">{d}</div>
                  <div className="text-2xs font-normal text-muted-foreground tabular-nums h-3">{dayDates[di] ?? ""}</div>
                </th>
              ))}
              <th className="text-right p-2">Total</th>
            </tr>
            <tr className="text-2xs uppercase tracking-wider text-muted-foreground">
              <th className="sticky left-0 bg-card z-10" />
              {DAYS.flatMap((d) => visibleShifts.map((s) => (
                <th key={`${d}-${s}`} className="font-medium pb-1">{s[0]}</th>
              )))}
              <th />
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 && (
              <tr>
                <td colSpan={2 + DAYS.length * visibleShifts.length} className="p-8 text-center text-muted-foreground">
                  {emptyMessage}
                </td>
              </tr>
            )}
            {lines.map((line) => {
              const lm = matrix.get(line)!;
              const total = lineTotals.get(line)?.minutes ?? 0;
              return (
                <tr key={line}>
                  <td className="p-2 font-medium sticky left-0 bg-card z-10 border-r border-border/60 whitespace-nowrap">
                    {line === "—" ? <span className="italic text-muted-foreground">{emptyRowLabel}</span> : line}
                  </td>
                  {DAYS.map((_, di) =>
                    visibleShifts.map((s) => {
                      const c = lm.get(`${di}-${s}`) ?? EMPTY_CELL;
                      const hasData = c.minutes > 0;
                      const summary =
                        `${line} • ${DAYS[di]} ${s}: ${formatCell(c.minutes)} (${c.count} ${countNoun})` +
                        (showUnresumed && c.systemMinutes > 0 ? unresumedNote(formatCell(c.systemMinutes)) : "");
                      const body = (
                        <div className="px-1 py-1.5 leading-tight">
                          <div className="font-semibold tabular-nums">
                            {hasData ? formatCell(c.minutes) : <span className="text-muted-foreground/40">—</span>}
                            {dagger(c)}
                          </div>
                          {c.count > 0 && <div className="text-2xs opacity-80 tabular-nums">{c.count}×</div>}
                        </div>
                      );
                      const key = `${line}-${di}-${s}`;
                      const explained = hasData && (c.stops?.length ?? 0) > 0;
                      return (
                        <td
                          key={key}
                          className={`text-center rounded-md ${hasData ? cellColor(c.minutes, grandMax) : "bg-muted/20"}`}
                          title={explained ? undefined : summary}
                        >
                          {explained ? (
                            <Popover open={detail.openKey === key} onOpenChange={(o) => detail.setOpen(key, o)}>
                              <PopoverTrigger asChild>
                                <button
                                  type="button"
                                  aria-label={`${summary}. Show the stops behind it`}
                                  className={cn(
                                    "block w-full rounded-md outline-none transition-shadow",
                                    "hover:ring-2 hover:ring-foreground/40 focus-visible:ring-2 focus-visible:ring-ring",
                                    detail.openKey === key && "ring-2 ring-foreground/60",
                                  )}
                                  onPointerEnter={(e) => detail.enter(key, e)}
                                  onPointerLeave={detail.leave}
                                >
                                  {body}
                                </button>
                              </PopoverTrigger>
                              <PopoverContent
                                side="top"
                                className="max-h-[min(30rem,var(--radix-popover-content-available-height))] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto"
                                onPointerEnter={detail.stay}
                                onPointerLeave={detail.leave}
                                // Hover must not pull focus out of the table; a tap or Enter still does.
                                onOpenAutoFocus={(e) => e.preventDefault()}
                              >
                                <CellDetail
                                  heading={`${line === "—" ? emptyRowLabel : line}, ${dayDates[di] ? `${DAYS[di]} ${dayDates[di]}` : `every ${DAYS[di]} in the range`}, ${s.toLowerCase()} shift`}
                                  cell={c}
                                  formatCell={formatCell}
                                  countNoun={countNoun}
                                  showUnresumed={showUnresumed}
                                />
                              </PopoverContent>
                            </Popover>
                          ) : body}
                        </td>
                      );
                    }),
                  )}
                  <td className="p-2 text-right font-semibold tabular-nums border-l border-border/60">
                    {formatCell(total)}
                    {dagger(lineTotals.get(line))}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {lines.length > 0 && (
            <tfoot>
              <tr className="border-t">
                <td className="p-2 font-semibold sticky left-0 bg-card">Totals</td>
                {DAYS.map((_, di) =>
                  visibleShifts.map((s) => {
                    const c = dayShiftTotals.get(`${di}-${s}`) ?? EMPTY_CELL;
                    return (
                      <td key={`tot-${di}-${s}`} className="text-center p-1 font-semibold tabular-nums text-muted-foreground">
                        {c.minutes > 0 ? formatCell(c.minutes) : "—"}
                        {dagger(c)}
                      </td>
                    );
                  }),
                )}
                <td className="p-2 text-right font-bold tabular-nums border-l border-border/60">
                  {grandTotalMinutes > 0 ? formatCell(grandTotalMinutes) : "—"}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
        {footer}
      </CardContent>
    </Card>
  );
}
