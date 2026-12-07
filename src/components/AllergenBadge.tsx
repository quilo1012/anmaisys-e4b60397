import { Badge } from "@/components/ui/badge";
import { ukAllergenOf } from "@/lib/ukAllergens";

/** Display only: the stored allergen text is never rewritten or hidden. */
export function AllergenBadge({ raw }: { raw: string }) {
  const match = ukAllergenOf(raw);
  if (!match) return <Badge variant="outline" title={`Stored allergen: ${raw}`}>{raw}</Badge>;
  return (
    <Badge
      className="border-transparent"
      style={{ backgroundColor: match.color, color: match.text }}
      title={`Stored allergen: ${raw}`}
    >
      {match.display}
    </Badge>
  );
}
