import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Loader2, ShieldCheck, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_PIN, MIN_PIN, validPin } from "@/lib/kioskLock";

/**
 * The office's one kiosk PIN (BLOCO 181).
 *
 * Every locked kiosk tablet unlocks with it: no PIN typed at each tablet, none to
 * forget, and changing it here changes it everywhere at once. The PIN goes to
 * `breaks_set_kiosk_pin`, which keeps only a bcrypt hash that nobody can read back —
 * so this card can say whether there is one, never what it is.
 */
export function KioskPinCard() {
  const qc = useQueryClient();
  const isSet = useQuery({
    queryKey: ["kiosk_pin_is_set"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("kiosk_pin_is_set");
      if (error) throw error;
      return data === true;
    },
    retry: false,
  });
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");

  const save = useMutation({
    mutationFn: async (next: string | null) => {
      if (next !== null) {
        if (!validPin(next)) throw new Error(`The PIN is ${MIN_PIN} to ${MAX_PIN} digits`);
        if (next !== again) throw new Error("The two PINs are different");
      }
      const { error } = await supabase.rpc("breaks_set_kiosk_pin", { p_pin: next });
      if (error) throw error;
      return next;
    },
    onSuccess: (next) => {
      setPin(""); setAgain("");
      toast.success(next === null ? "Kiosk PIN removed: each tablet uses its own PIN again" : "Kiosk PIN saved: every locked tablet now unlocks with it");
      qc.invalidateQueries({ queryKey: ["kiosk_pin_is_set"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isSet.isError) return null; // BLOCO 181 not applied to this database yet.

  return (
    <Card className="max-w-lg" data-testid="kiosk-pin-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><KeyRound className="h-4 w-4" /> Kiosk PIN</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className={isSet.data ? "flex items-center gap-2 text-sm font-medium text-emerald-700" : "flex items-center gap-2 text-sm text-muted-foreground"}>
          {isSet.isPending ? <Loader2 className="h-4 w-4 animate-spin" />
            : isSet.data ? <><ShieldCheck className="h-4 w-4" /> A kiosk PIN is set for every tablet.</>
            : <><ShieldOff className="h-4 w-4" /> No kiosk PIN yet: each tablet is locked with its own.</>}
        </p>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(pin); }}>
          <div className="flex flex-wrap gap-2">
            <Input type="password" inputMode="numeric" autoComplete="new-password" maxLength={MAX_PIN} value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} placeholder={isSet.data ? "New PIN" : "PIN"} className="w-36" aria-label="Kiosk PIN" />
            <Input type="password" inputMode="numeric" autoComplete="new-password" maxLength={MAX_PIN} value={again}
              onChange={(e) => setAgain(e.target.value.replace(/\D/g, ""))} placeholder="Same PIN again" className="w-36" aria-label="Kiosk PIN again" />
            <Button type="submit" disabled={save.isPending || !pin}>{isSet.data ? "Change PIN" : "Set PIN"}</Button>
          </div>
        </form>
        {isSet.data && (
          <Button type="button" variant="ghost" size="sm" className="text-destructive" disabled={save.isPending}
            onClick={() => { if (window.confirm("Remove the kiosk PIN? Tablets locked with it stay locked until someone unlocks them with a PIN set again here.")) save.mutate(null); }}>
            Remove the kiosk PIN
          </Button>
        )}
        <p className="text-xs text-muted-foreground">
          {MIN_PIN} to {MAX_PIN} digits. On a tablet, <b>Lock tablet</b> then locks it to its station straight away, and holding the clock for three
          seconds asks for this PIN to unlock it. The PIN is kept scrambled: nobody, here or on a tablet, can read it back.
        </p>
      </CardContent>
    </Card>
  );
}
