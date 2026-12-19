import { useCallback, useEffect, useRef, useState } from "react";

/**
 * O que uma verificação pedida à mão encontrou.
 *
 *  - `updated`  — há build novo; a página vai recarregar.
 *  - `current`  — já está no mais recente. Vale a pena dizê-lo: sem resposta, quem carrega
 *                 no botão não sabe se funcionou e carrega outra vez.
 *  - `unknown`  — não deu para perguntar (sem rede, ou em dev, onde não há `/assets/`).
 */
export type UpdateCheck = "updated" | "current" | "unknown";

/**
 * Work that a reload would destroy, and that the updater must wait for.
 *
 * Found 19/12/2026 on WO #1925: an engineer on an iPhone tapped Before/After, the camera
 * took the page to the background, a build published that morning was pending, and the
 * updater reloaded the page under the open camera. The photo came back to a page that no
 * longer existed; not one upload reached Storage, and the order was finished without
 * photos. Choosing a file and sending it are in progress just like a half-typed entry.
 *
 * Two kinds of hold, counted separately:
 *  - `holdAppReload()` — explicit, for an upload in flight. Returns its own release,
 *    which is safe to call more than once.
 *  - the file picker — taken by any click on an `<input type="file">` (the camera on a
 *    phone), given back when that input reports `change` or `cancel`, or when the page
 *    is back in front and a moment has passed (older Safari sends no `cancel`).
 */
let explicitHolds = 0;
let pickerOpen = false;

export function holdAppReload(): () => void {
  explicitHolds += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    explicitHolds = Math.max(0, explicitHolds - 1);
  };
}

const reloadIsHeld = () => explicitHolds > 0 || pickerOpen;

/** Wraps a piece of work so no new build reloads the page until it settles. */
export async function withAppReloadHeld<T>(work: () => Promise<T>): Promise<T> {
  const release = holdAppReload();
  try {
    return await work();
  } finally {
    release();
  }
}

/**
 * Keeps the tablet on the latest deployed build without a manual refresh.
 * Vite emits a hashed `/assets/index-*.js` entry that changes on every publish,
 * so we compare the currently-running entry against the one in the freshly
 * fetched index.html. When a new build is out:
 *   - if the app is backgrounded → reload right away (zero interruption) — unless the
 *     camera/file picker or an upload is what put it there (see `holdAppReload`);
 *   - if it's in use → expose `updateReady` so the UI can show a prominent
 *     "Update now" banner, and still auto-reload the next time the app is
 *     backgrounded, so we never wipe a half-typed entry or leave the tablet
 *     stuck on a stale build.
 *
 * Returns `{ updateReady, reloadNow, checkNow, checking }` for the banner in
 * <AppBanners/> and para o botão de "Check for updates".
 *
 * `checkNow` existe porque a deteção automática tem um ritmo: 15 s depois de abrir, depois
 * de 2 em 2 minutos, e sempre que a app volta ao primeiro plano. Para quem acabou de
 * publicar e quer ver a mudança agora, dois minutos é tempo a mais — e sem forma de
 * forçar, a saída era fechar a app e voltar a abrir. É pedir a mesma pergunta já, à
 * ordem, e dizer a resposta mesmo quando é "já estás no mais recente".
 */
export function useAppUpdater() {
  const baselineRef = useRef<string | null>(null);
  const pendingRef = useRef(false);
  const fetchRef = useRef<(() => Promise<string | null>) | null>(null);
  const [updateReady, setUpdateReady] = useState(false);
  const [checking, setChecking] = useState(false);

  const reloadNow = useCallback(() => { location.reload(); }, []);

  /**
   * A verificação pedida à mão. Recarrega sozinha quando encontra build novo — quem
   * carregou no botão pediu exactamente isso, e um segundo passo ("encontrei, queres
   * recarregar?") só põe outro toque entre a pessoa e a versão nova.
   */
  const checkNow = useCallback(async (): Promise<UpdateCheck> => {
    const ask = fetchRef.current;
    if (!ask || !baselineRef.current) return "unknown";
    setChecking(true);
    try {
      const latest = await ask();
      if (!latest) return "unknown";
      if (latest === baselineRef.current) return "current";
      location.reload();
      return "updated";
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    const currentEntry = (): string | null => {
      const scripts = Array.from(document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]'));
      const asset = scripts.map((s) => s.src).find((s) => /\/assets\/.*\.js/.test(s));
      return asset ? new URL(asset, location.href).pathname : null;
    };
    baselineRef.current = currentEntry();
    // Only meaningful for a production build (dev has no /assets/ entry).
    if (!baselineRef.current) return;

    let stopped = false;

    const fetchLatestEntry = async (): Promise<string | null> => {
      try {
        const res = await fetch(`/index.html?_=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return null;
        const html = await res.text();
        const m =
          html.match(/<script[^>]+type="module"[^>]+src="([^"]*\/assets\/[^"]+\.js)"/i) ??
          html.match(/src="([^"]*\/assets\/index[^"]+\.js)"/i);
        return m ? new URL(m[1], location.href).pathname : null;
      } catch {
        return null;
      }
    };

    // O botão usa a mesma pergunta que o temporizador, e não uma cópia dela.
    fetchRef.current = fetchLatestEntry;

    const onUpdateDetected = () => {
      if (pendingRef.current) return;
      // Backgrounded with nothing in progress → reload straight away, no interruption.
      // Backgrounded by the camera or an upload is not idle: wait like an in-use page.
      if (document.visibilityState === "hidden" && !reloadIsHeld()) { location.reload(); return; }
      // In use → surface the banner and remember to reload once idle.
      pendingRef.current = true;
      setUpdateReady(true);
    };

    const check = async () => {
      if (stopped || !baselineRef.current) return;
      const latest = await fetchLatestEntry();
      if (latest && latest !== baselineRef.current) onUpdateDetected();
    };

    // The camera / file picker. Capture phase, so it is seen before any handler can stop
    // it, and a programmatic `input.click()` (how the Before/After buttons open it) counts.
    let pickerFallback: number | undefined;
    const isFileInput = (t: EventTarget | null) =>
      t instanceof HTMLInputElement && t.type === "file";
    const closePicker = () => {
      pickerOpen = false;
      window.clearTimeout(pickerFallback);
    };
    const onClick = (e: Event) => {
      if (!isFileInput(e.target)) return;
      pickerOpen = true;
      window.clearTimeout(pickerFallback);
    };
    const onPickerDone = (e: Event) => { if (isFileInput(e.target)) closePicker(); };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (pendingRef.current && !reloadIsHeld()) location.reload();
      } else {
        // Back from the camera. `change` normally follows at once; if it never comes
        // (cancelled on a Safari without the `cancel` event) let go a little later, so a
        // dismissed picker cannot hold updates back for the rest of the day.
        if (pickerOpen) {
          window.clearTimeout(pickerFallback);
          pickerFallback = window.setTimeout(closePicker, 5_000);
        }
        check();
      }
    };

    const interval = window.setInterval(check, 2 * 60 * 1000);
    const first = window.setTimeout(check, 15_000);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("click", onClick, true);
    document.addEventListener("change", onPickerDone, true);
    document.addEventListener("cancel", onPickerDone, true);

    return () => {
      stopped = true;
      fetchRef.current = null;
      window.clearInterval(interval);
      window.clearTimeout(first);
      closePicker();
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("change", onPickerDone, true);
      document.removeEventListener("cancel", onPickerDone, true);
    };
  }, []);

  return { updateReady, reloadNow, checkNow, checking };
}
