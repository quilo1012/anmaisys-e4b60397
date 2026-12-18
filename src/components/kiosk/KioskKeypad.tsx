import { useState } from "react";
import { Delete } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Big on-screen number pad for the break kiosk (BLOCO 174): a tablet has no keyboard,
 * and the employee types the number printed on their FOB or badge.
 */
export function KioskKeypad({ onSubmit, onCancel }: { onSubmit: (code: string) => void; onCancel: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const press = (d: string) => { setError(null); setCode((c) => (c.length < 16 ? c + d : c)); };
  const submit = () => {
    if (code.length < 4) { setError("Type the number on your FOB or badge"); return; }
    onSubmit(code);
  };
  const key = "h-20 rounded-2xl text-3xl font-bold [&_svg]:!size-8";
  return (
    <div className="flex w-full max-w-md flex-col items-center gap-4">
      <h1 className="text-4xl font-extrabold tracking-tight">Type your code</h1>
      <div className="flex h-20 w-full items-center justify-center rounded-2xl border-2 bg-muted/30 font-figure text-4xl font-bold tracking-widest tabular-nums" aria-live="polite">
        {code || <span className="text-2xl font-normal tracking-normal text-muted-foreground">10 digits on your FOB</span>}
      </div>
      {error && <p className="text-lg text-destructive" role="alert">{error}</p>}
      <div className="grid w-full grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <Button key={d} type="button" variant="outline" className={key} onClick={() => press(d)}>{d}</Button>
        ))}
        <Button type="button" variant="outline" className={key} aria-label="Delete" onClick={() => { setError(null); setCode((c) => c.slice(0, -1)); }}>
          <Delete className="h-8 w-8" />
        </Button>
        <Button type="button" variant="outline" className={key} onClick={() => press("0")}>0</Button>
        <Button type="button" className={`${key} bg-emerald-600 text-white hover:bg-emerald-700`} onClick={submit}>OK</Button>
      </div>
      <Button type="button" variant="ghost" size="lg" onClick={onCancel}>Cancel</Button>
    </div>
  );
}
