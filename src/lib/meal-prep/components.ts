/**
 * Pure zero-dependency helpers for optional Meal Prep nutrition components
 * (Protein, Karbohidrat, Serat/Sayur).
 * Stored backward-compatibly inside the existing `notes` column so zero SQL migration
 * is required and CSV exports remain cleanly human-readable.
 */

export interface MealComponents {
  protein: string;
  carbs: string;
  fiber: string;
  plainNotes: string;
}

const COMPONENT_LINE_REGEX = /^\[GIZI:\s*(.+?)\](?:\r?\n|$)/;

function cleanPart(val?: string | null): string {
  return (val || "")
    .replace(/[\r\n\[\]|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseMealComponents(rawNotes?: string | null): MealComponents {
  const text = (rawNotes || "").trim();
  if (!text) {
    return { protein: "", carbs: "", fiber: "", plainNotes: "" };
  }

  const match = text.match(COMPONENT_LINE_REGEX);
  if (!match) {
    return { protein: "", carbs: "", fiber: "", plainNotes: text };
  }

  let protein = "";
  let carbs = "";
  let fiber = "";

  const pairs = match[1].split("|").map((p) => p.trim());
  for (const pair of pairs) {
    const colon = pair.indexOf(":");
    if (colon < 0) continue;
    const key = pair.slice(0, colon).trim().toLowerCase();
    const val = pair.slice(colon + 1).trim();
    if (key === "protein") protein = val;
    else if (key === "karbo" || key === "karbohidrat") carbs = val;
    else if (key === "serat" || key === "sayur") fiber = val;
  }

  const plainNotes = text.slice(match[0].length).trim();
  return { protein, carbs, fiber, plainNotes };
}

export function serializeMealComponents(input: {
  protein?: string | null;
  carbs?: string | null;
  fiber?: string | null;
  plainNotes?: string | null;
}): string {
  const protein = cleanPart(input.protein);
  const carbs = cleanPart(input.carbs);
  const fiber = cleanPart(input.fiber);
  const plain = (input.plainNotes || "").trim();

  const parts: string[] = [];
  if (protein) parts.push(`Protein: ${protein}`);
  if (carbs) parts.push(`Karbo: ${carbs}`);
  if (fiber) parts.push(`Serat: ${fiber}`);

  if (parts.length === 0) return plain;
  const header = `[GIZI: ${parts.join(" | ")}]`;
  return plain ? `${header}\n${plain}` : header;
}

export function hasMealComponents(c: Pick<MealComponents, "protein" | "carbs" | "fiber">): boolean {
  return Boolean(c.protein.trim() || c.carbs.trim() || c.fiber.trim());
}

/**
 * Composes a clean 1-line menu title when the user only fills optional components
 * (Protein / Karbohidrat / Serat) without typing a separate menu name.
 */
export function composeMenuName(
  menuInput: string | undefined | null,
  comps: { protein?: string | null; carbs?: string | null; fiber?: string | null }
): string {
  const explicit = (menuInput || "").trim();
  if (explicit) return explicit;
  return [cleanPart(comps.protein), cleanPart(comps.carbs), cleanPart(comps.fiber)]
    .filter(Boolean)
    .join(", ");
}
