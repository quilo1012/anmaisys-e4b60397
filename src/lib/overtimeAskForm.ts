import { windowMinutes } from "@/lib/overtimeShifts";

/**
 * Regras do formulário "New overtime ask", fora do componente para poderem ser testadas.
 *
 * Antes, "People needed" aceitava 99999 e o texto de ajuda dizia "The first -5 to say
 * yes are booked" enquanto o erro só aparecia num toast. Aqui o número é lido uma vez,
 * com um teto, e a ajuda só fala de um número que é válido.
 */

/** Mais do que isto num só pedido é engano de digitação; quem precisa de mais divide o pedido. */
export const MAX_OVERTIME_HEADCOUNT = 50;

export type Headcount = { value: number | null; error: string | null };

/** Vazio = sem limite (todos os que dizem sim, BLOCO 102). Senão, um inteiro de 1 a 50. */
export function parseHeadcount(raw: string): Headcount {
  const s = raw.trim();
  if (s === "") return { value: null, error: null };
  if (!/^\d+$/.test(s)) return { value: null, error: "Use a whole number, or leave it empty." };
  const n = Number(s);
  if (n < 1) return { value: null, error: "Must be at least 1, or leave it empty." };
  if (n > MAX_OVERTIME_HEADCOUNT) {
    return { value: null, error: `At most ${MAX_OVERTIME_HEADCOUNT} per ask. Split it into more asks if you need more people.` };
  }
  return { value: n, error: null };
}

/** O texto por baixo do campo. Nunca repete um número inválido. */
export function headcountHint(raw: string): string {
  const { value } = parseHeadcount(raw);
  if (value != null) return `The first ${value} to say yes ${value === 1 ? "is" : "are"} booked; anyone after goes on the reserve list.`;
  return "Empty: everyone who says yes is booked, and you get an alert for each.";
}

/**
 * Horas que os pedidos podem gerar, no máximo: pedidos × pessoas × duração da janela.
 * `null` quando não há número de pessoas — aí não há teto, e o ecrã diz isso.
 */
export function plannedHoursCeiling(asks: number, headcount: number | null, startsAt: string, endsAt: string): number | null {
  if (headcount == null) return null;
  return Math.round((asks * headcount * windowMinutes(startsAt, endsAt)) / 60 * 10) / 10;
}
