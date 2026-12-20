import { cn } from "@/lib/utils";
import { sameTitle, useShellTitle } from "@/components/shell/shellTitle";
// The white lockup on a transparent ground (the sign-in screen's). Not
// `appliedlogo.jpeg`: that is the same lockup baked onto a blue box, 248 x 100, and
// squeezed into a square tile with `object-cover` it was cut to "APPLIE / NUTRIT"
// (employee Home, 20/12/2026). This one sits straight on the navy at its own shape.
import appliedLockup from "@/assets/applied-nutrition-white.png";

/**
 * The band at the top of a screen naming which module you are in.
 *
 * NOT `SectionHeading`, which is a small-caps divider between groups WITHIN a page,
 * and not `PageHeader`, which is a plain title row. Three objects, three names — it
 * was called `SectionHeader`, one letter from `SectionHeading`, sitting in the same
 * folder. The app had just been through eight components for "a label and a number",
 * three of them called `Kpi`, and this was the same trap being set again.
 *
 * The board had a navy band; Employee, Annual Leave, Attendance and Finance Close each
 * had a bare `<h1>` on white. Five screens about the same hundred and seventy-six
 * people, reached through the same tabs, behind the same PIN — and two different
 * headers between them, so moving from the board to the close read as leaving the
 * section rather than turning a page.
 *
 * The navy is the board's own, promoted to a token and given to all five. It is the
 * one heavy element on the page, which is what lets everything under it stay quiet.
 *
 * The eyebrow says WORKFORCE on every one of them. Not decoration: it is the answer to
 * "where am I" for somebody who arrived on the Finance Close from a link and has never
 * seen the tabs.
 */
export function ModuleHeader({
  title, description, module = "Workforce", brand = false, compact = false, children, className,
}: {
  title: string;
  description?: string;
  /**
   * The tab set this screen belongs to — the answer to "where am I".
   *
   * Era texto cravado dentro do componente, o que fazia dele um `WorkforceHeader`
   * com nome de primitivo. Custou uma contradição real: o Production Headcount está
   * no grupo Production da barra lateral e a banda dizia-lhe Workforce, por isso o
   * ecrã dava duas respostas diferentes à mesma pergunta.
   *
   * Nomeia o conjunto de separadores em que se pode andar, e não o grupo da barra
   * lateral: é entre separadores que se navega sem sair da página.
   */
  module?: string;
  /**
   * Show the Applied Nutrition mark inside the band.
   *
   * Off by default, and that is the point: on a desktop the sidebar already carries
   * it, and a second one on the same screen is noise. The floor answers overtime from
   * a phone, where the sidebar is a closed drawer and nothing on the page says whose
   * system this is — so the mark rides here, and only below the width where the
   * sidebar appears.
   */
  brand?: boolean;
  /**
   * One row, for a screen whose subject is below the band rather than in it.
   *
   * The board's band was three lines of title (eyebrow, name, description) beside a row
   * of controls, and on a 1366×768 laptop that band, the tabs above it and the shift
   * bar under it pushed Line 1 to the bottom edge of the screen. Compact drops the
   * eyebrow — the Workforce tabs directly above already answer "where am I" — and moves
   * the description into the title's tooltip, so the band is one line of controls tall.
   */
  compact?: boolean;
  /** Controls belonging to this screen — a period picker, Export, Print. */
  children?: React.ReactNode;
  className?: string;
}) {
  const echoes = sameTitle(useShellTitle(), title);
  return (
    <header
      className={cn(
        "rounded-xl bg-[hsl(var(--section))] text-white shadow-sm",
        compact ? "px-4 py-2" : "p-4",
        // Ink on paper: the navy would print as a solid block and the page is meant to
        // be handed to somebody.
        "print:bg-white print:p-0 print:text-black print:shadow-none",
        // Nothing left to draw on a phone once the title is the top bar's.
        echoes && !children && !brand && "hidden sm:block",
        compact && "px-3 sm:px-4",
        className,
      )}
    >
      <div className={cn("flex flex-wrap justify-between", brand && !compact ? "items-start" : "items-center", compact ? "gap-x-3 gap-y-2" : "gap-3")}>
        {compact ? (
          <h1
            className={cn(
              "shrink-0 font-display text-lg font-bold leading-tight tracking-tight",
              // Same words as the phone's top bar: kept for a screen reader, not drawn.
              echoes && "sr-only sm:not-sr-only",
            )}
            title={description}
          >
            {title}
          </h1>
        ) : (
          // `min-w-[12rem]`: with only `min-w-0` the controls beside it squeezed this
          // column to one letter a line on a phone ("W / O / R / K / F…") instead of
          // wrapping under it.
          <div className={cn("min-w-[12rem] flex-1", echoes && "hidden sm:block")}>
            <div className="font-display text-2xs font-semibold uppercase tracking-[0.18em] text-white/60 print:text-black/50">
              {module}
            </div>
            <h1 className="truncate font-display text-xl font-bold tracking-tight">{title}</h1>
            {description && (
              <p className="text-xs text-white/70 print:text-black/70">{description}</p>
            )}
          </div>
        )}
        {brand && (
          // After the title, not before it: the title keeps the band's left edge, the
          // same edge as the cards under it, and the mark signs the band from the right.
          // Height-led with `w-auto`, so the lockup is never cropped or squashed,
          // whatever its proportions; `order-first` on a narrow band would push the
          // greeting off that edge, so it stays last.
          <div className="flex shrink-0 items-center self-start pt-0.5 md:hidden">
            <img
              src={appliedLockup}
              alt="Applied Nutrition"
              width={248}
              height={100}
              className="h-7 w-auto select-none opacity-95 print:invert"
              draggable={false}
            />
          </div>
        )}
        {children && (
          // Below 640px the controls start at the left edge and wrap in reading order;
          // right-aligned, they stacked into a ragged column under the title.
          <div className={cn("flex flex-wrap items-center gap-2", compact && "min-w-0 flex-1 justify-start sm:justify-end")}>{children}</div>
        )}
      </div>
    </header>
  );
}
