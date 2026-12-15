/** Packing is recorded manually on the tablet; never consume iTouch for this line. */
export function isManualOnlyIntouchLine(line: string | null | undefined): boolean {
  return String(line ?? "").trim().toLowerCase().replace(/[\s_-]+/g, " ") === "gel packing";
}

/** Filter before forming API machine IDs, so an accidental active mapping cannot opt in. */
export function intouchMappingsForLines<T extends { line_id: string | null }>(
  mappings: readonly T[],
  lines: readonly { id: string; name: string }[],
): T[] {
  const names = new Map(lines.map(line => [line.id, line.name]));
  return mappings.filter(mapping => !isManualOnlyIntouchLine(names.get(mapping.line_id ?? "")));
}