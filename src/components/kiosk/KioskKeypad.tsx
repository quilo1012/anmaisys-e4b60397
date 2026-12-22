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
  // `coarse:` repeats each height: the Button base sets `coarse:h-12` for touch screens,
  // which otherwise wins over a plain height and squashed these keys on the tablets.
  const key = "h-16 coarse:h-16 sm:h-[4.5rem] sm:coarse:h-[4.5rem] rounded-xl border-an-line bg-white text-3xl font-bold text-an-navy shadow-none hover:bg-an-paper active:bg-an-line [&_svg]:!size-8";
  return (
    // Two columns on a landscape tablet so the whole pad, Cancel included, fits an 800 px
    // tall screen; one column on a standing one.
    <div className="grid w-full max-w-3xl items-center gap-6 lg:grid-cols-[1fr_1.1fr] lg:gap-10">
      <div className="flex flex-col gap-4 text-center lg:text-left">
        <h1 className="font-display text-4xl font-extrabold tracking-tight text-an-navy">{title}</h1>
        {hint && <p className="text-lg text-muted-foreground">{hint}</p>}
        <div className={`flex h-20 w-full items-center justify-center rounded-xl border-2 bg-white font-figure text-4xl font-bold tracking-widest text-an-navy tabular-nums ${shown ? "border-destructive" : code ? "border-an-blue" : "border-an-line"}`} aria-live="polite">
          {code
            ? (masked ? "•".repeat(code.length) : code)
            : <span className="font-sans text-xl font-normal tracking-normal text-muted-foreground">{placeholder}</span>}
        </div>
        {shown && <p className="text-lg text-destructive" role="alert">{shown}</p>}
        <Button type="button" variant="outline" size="lg" className="hidden h-14 coarse:h-14 w-full border-an-line text-lg lg:flex" onClick={onCancel}>Cancel</Button>
      </div>
      <div className="flex flex-col gap-3">
        <div className="grid w-full grid-cols-3 gap-3">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
            <Button key={d} type="button" variant="outline" className={key} onClick={() => press(d)}>{d}</Button>
          ))}
          <Button type="button" variant="outline" className={key} aria-label="Delete" onClick={() => { setError(null); setCode((c) => c.slice(0, -1)); }}>
            <Delete className="h-8 w-8" />
          </Button>
          <Button type="button" variant="outline" className={key} onClick={() => press("0")}>0</Button>
          <Button type="button" className={`${key} border-an-green bg-an-green text-white hover:bg-an-green-hover active:bg-an-green-hover`} onClick={submit}>{submitLabel}</Button>
        </div>
        <Button type="button" variant="outline" size="lg" className="h-14 coarse:h-14 w-full border-an-line text-lg lg:hidden" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
