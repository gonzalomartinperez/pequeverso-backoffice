import { es } from "#shared/i18n/messages/client.ts";
import { nextIndex } from "#shared/kit/roving.ts";
import { destinationsFor } from "./nav-model.ts";
import { type CommandAction, GO_KEYS } from "./shortcut-model.ts";

/**
 * Command registry and fuzzy filter of the palette (design playbook section 11). Destinations come
 * from the same role filter as the sidebar, so the owner-only ones never exist for a viewer.
 * Seams, not built because the data is not available to the shell without a new endpoint: "copiar
 * versión" (the build version renders only in the server footer slot) and finding a run by id
 * prefix (the runs list belongs to the Ejecuciones page). Conversation content is never searched.
 */
type CommandGroup = "go" | "actions";

export type Command = {
  id: string;
  group: CommandGroup;
  label: string;
  /** Extra words that match without being shown (aliases, English names). */
  keywords: string;
  /** Shortcut keys shown as a hint. */
  keys: readonly string[];
  action: CommandAction;
};

export function commandsFor(owner: boolean): Command[] {
  const labels = es.shell.commands;
  const go = destinationsFor(owner).map(
    (item): Command => ({
      id: `go-${item.id}`,
      group: "go",
      label: item.label,
      keywords: labels.goKeywords,
      keys: ["g", GO_KEYS[item.id]],
      action: { type: "go", href: item.href },
    }),
  );
  const actions: Omit<Command, "group">[] = [
    {
      id: "theme-light",
      label: es.shell.theme.light,
      keywords: "tema claro light",
      keys: [],
      action: { type: "setTheme", value: "light" },
    },
    {
      id: "theme-dark",
      label: es.shell.theme.dark,
      keywords: "tema oscuro dark noche",
      keys: [],
      action: { type: "setTheme", value: "dark" },
    },
    {
      id: "theme-system",
      label: es.shell.theme.system,
      keywords: "tema automatico system",
      keys: [],
      action: { type: "setTheme", value: "system" },
    },
    {
      id: "density-comfortable",
      label: es.shell.density.comfortable,
      keywords: "densidad espaciado",
      keys: [],
      action: { type: "setDensity", value: "comfortable" },
    },
    {
      id: "density-compact",
      label: es.shell.density.compact,
      keywords: "densidad espaciado",
      keys: [],
      action: { type: "setDensity", value: "compact" },
    },
    {
      id: "rail",
      label: labels.rail,
      keywords: "barra lateral sidebar",
      keys: ["["],
      action: { type: "rail" },
    },
    {
      id: "refresh",
      label: labels.refresh,
      keywords: "recargar refrescar",
      keys: ["r"],
      action: { type: "refresh" },
    },
    {
      id: "help",
      label: labels.help,
      keywords: "ayuda atajos teclado",
      keys: ["?"],
      action: { type: "help" },
    },
  ];
  return [...go, ...actions.map((item): Command => ({ group: "actions", ...item }))];
}

/** Lower case without accents, so "catalogo" finds "Catálogo". */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function isSubsequence(needle: string, haystack: string): boolean {
  let at = 0;
  for (const char of haystack) if (char === needle[at]) at++;
  return at === needle.length;
}

function tokenScore(token: string, label: string, keywords: string): number {
  if (label.startsWith(token)) return 100;
  if (label.split(" ").some((word) => word.startsWith(token))) return 80;
  if (label.includes(token)) return 60;
  if (keywords.includes(token)) return 40;
  return token.length >= 3 && isSubsequence(token, label) ? 20 : 0;
}

/** Every word of the query must match; the sum ranks (prefix, word start, substring, alias, letters in order). */
export function matchScore(query: string, command: Pick<Command, "label" | "keywords">): number {
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  const label = normalize(command.label);
  const keywords = normalize(command.keywords);
  let total = 0;
  for (const token of tokens) {
    const score = tokenScore(token, label, keywords);
    if (score === 0) return 0;
    total += score;
  }
  return total;
}

/** An empty query keeps the registry order; otherwise best score first, ties in registry order. */
export function filterCommands(commands: readonly Command[], query: string): Command[] {
  if (!query.trim()) return [...commands];
  return commands
    .map((command, index) => ({ command, index, score: matchScore(query, command) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.command);
}

export type Section = { group: CommandGroup; items: Command[] };

/** Results split into their groups (destinations first); the flat order is what arrows walk. */
export function groupCommands(commands: readonly Command[]): Section[] {
  return (["go", "actions"] as const)
    .map((group) => ({ group, items: commands.filter((command) => command.group === group) }))
    .filter((section) => section.items.length > 0);
}

export type ComboStep = { type: "move"; index: number } | { type: "run"; command: Command };

/** What a key does in the combobox input: arrows move the highlight (wrapping), Enter runs it. */
export function comboStep(
  key: string,
  current: number,
  results: readonly Command[],
): ComboStep | null {
  if (key === "Enter") {
    const command = results[current];
    return command ? { type: "run", command } : null;
  }
  const index =
    key === "ArrowDown" || key === "ArrowUp"
      ? nextIndex(key, current, results.length, "vertical")
      : null;
  return index === null ? null : { type: "move", index };
}
