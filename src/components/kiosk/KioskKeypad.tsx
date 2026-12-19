import { useState } from "react";
import { Delete } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Big on-screen number pad for the break kiosk (BLOCO 174): a tablet has no keyboard,
 * and the employee types the number printed on their FOB or badge. Also the PIN pad
 * that locks and unlocks the tablet (BLOCO 176), where the digits are hidden.
 */
export function KioskKeypad({
  onSubmit,
  onCancel,
  title = "Type your code",
  placeholder = "10 digits on your FOB",
  hint,
  error: outerError,
  masked = false,
  minLength = 4,
  maxLength = 16,
  submitLabel = "OK",
}: {
  onSubmit: (code: string) => void;
  onCancel: () => void;
  title?: string;
  placeholder?: string;
  hint?: string;
  error?: string | null;
  masked?: boolean;
  minLength?: number;
  maxLength?: number;
  submitLabel?: string;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const press = (d: string) => { setError(null); setCode((c) => (c.length < maxLength ? c + d : c)); };
  const submit = () => {
    if (code.length < minLength) { setError(masked ? `At least ${minLength} digits` : "Type the number on your FOB or badge"); return; }
    onSubmit(code);
    if (masked) setCode("");
  };
  const shown = error ?? outerError ?? null;
  const key = "h-20 rounded-2xl text-3xl font-bold [&_svg]:!size-8";
  return (
    <div className="flex w-full max-w-md flex-col items-center gap-4">
      <h1 className="text-4xl font-extrabold tracking-tight">{title}</h1>
      {hint && <p className="text-center text-lg text-muted-foreground">{hint}</p>}
      <div className="flex h-20 w-full items-center justify-center rounded-2xl border-2 bg-muted/40 font-figure text-4xl font-bold tracking-widest tabular-nums" aria-live="polite">
        {code
          ? (masked ? "•".repeat(code.length) : code)
          : <span className="text-2xl font-normal tracking-normal text-muted-foreground">{placeholder}</span>}
      </div>
      {shown && <p className="text-lg text-destructive" role="alert">{shown}</p>}
      <div className="grid w-full grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <Button key={d} type="button" variant="outline" className={key} onClick={() => press(d)}>{d}</Button>
        ))}
        <Button type="button" variant="outline" className={key} aria-label="Delete" onClick={() => { setError(null); setCode((c) => c.slice(0, -1)); }}>
          <Delete className="h-8 w-8" />
        </Button>
        <Button type="button" variant="outline" className={key} onClick={() => press("0")}>0</Button>
        <Button type="button" className={`${key} bg-emerald-600 text-white hover:bg-emerald-700`} onClick={submit}>{submitLabel}</Button>
      </div>
      <Button type="button" variant="ghost" size="lg" onClick={onCancel}>Cancel</Button>
    </div>
  );
}
