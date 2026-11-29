/** "Dream Team" -> "Dream-Team"; accents folded, anything unsafe dropped. */
export function slug(text: string, fallback = "Team"): string {
  const s = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s || fallback;
}

/** Fillmark-Dream-Team-2027.xlsx */
export function exportFileName(
  team: { teamName: string; year: number },
  ext: "xlsx" | "csv" | "ics",
  suffix?: string,
): string {
  const parts = ["Fillmark", slug(team.teamName), String(team.year)];
  if (suffix) parts.push(slug(suffix, ""));
  return `${parts.filter(Boolean).join("-")}.${ext}`;
}
