import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  comboStep,
  commandsFor,
  filterCommands,
  groupCommands,
  matchScore,
  normalize,
} from "../../src/features/auth/presentation/shell/command-model.ts";

const labels = (list: { label: string }[]) => list.map((item) => item.label);

describe("command registry", () => {
  it("never lists Accesos for a viewer, and lists it for the owner", () => {
    assert.ok(!labels(commandsFor(false)).includes("Accesos"));
    assert.ok(labels(commandsFor(true)).includes("Accesos"));
    const viewerGo = commandsFor(false).filter((item) => item.group === "go");
    assert.ok(viewerGo.every((item) => item.action.type === "go"));
    assert.ok(
      viewerGo.every((item) => item.action.type !== "go" || item.action.href !== "/panel/accesos"),
    );
  });

  it("has unique ids, destinations first, and the g-sequence as a hint", () => {
    const all = commandsFor(true);
    assert.equal(new Set(all.map((item) => item.id)).size, all.length);
    assert.equal(all[0]?.group, "go");
    assert.deepEqual(all[0]?.keys, ["g", "r"]);
  });

  it("offers no command that needs data the shell does not have", () => {
    const text = labels(commandsFor(true)).join("|").toLowerCase();
    assert.ok(!text.includes("versión"));
    assert.ok(!text.includes("conversación"));
  });
});

describe("fuzzy filter", () => {
  const all = commandsFor(true);

  it("keeps registry order for an empty or blank query", () => {
    assert.deepEqual(filterCommands(all, ""), all);
    assert.deepEqual(filterCommands(all, "   "), all);
  });

  it("ignores accents and case", () => {
    assert.equal(normalize("Catálogo"), "catalogo");
    assert.equal(labels(filterCommands(all, "CATALOGO"))[0], "Catálogo");
  });

  it("ranks a prefix above a later word, a substring and an alias", () => {
    assert.equal(matchScore("ej", { label: "Ejecuciones", keywords: "" }), 100);
    assert.equal(matchScore("ej", { label: "Las ejecuciones", keywords: "" }), 80);
    assert.equal(matchScore("jec", { label: "Ejecuciones", keywords: "" }), 60);
    assert.equal(matchScore("dark", { label: "Tema oscuro", keywords: "dark" }), 40);
    assert.equal(matchScore("ejs", { label: "Ejecuciones", keywords: "" }), 20);
    assert.equal(matchScore("zz", { label: "Ejecuciones", keywords: "" }), 0);
  });

  it("requires every word and does not use one-letter subsequences", () => {
    assert.equal(matchScore("tema oscuro", { label: "Tema oscuro", keywords: "" }), 180);
    assert.equal(matchScore("tema zzz", { label: "Tema oscuro", keywords: "" }), 0);
    assert.equal(matchScore("q", { label: "Resumen", keywords: "" }), 0);
    // Two letters in order would match almost anything: only three or more count.
    assert.equal(matchScore("rn", { label: "Resumen", keywords: "" }), 0);
    assert.equal(matchScore("rmn", { label: "Resumen", keywords: "" }), 20);
  });

  it("filters, orders by score then registry order, and can be empty", () => {
    assert.deepEqual(labels(filterCommands(all, "tema")).slice(0, 3), [
      "Tema claro",
      "Tema oscuro",
      "Tema del sistema",
    ]);
    assert.equal(labels(filterCommands(all, "ac"))[0], "Actividad del sitio");
    assert.deepEqual(filterCommands(all, "xyzxyz"), []);
  });

  it("groups results, drops empty groups and keeps destinations first", () => {
    assert.deepEqual(
      groupCommands(all).map((section) => section.group),
      ["go", "actions"],
    );
    assert.deepEqual(
      groupCommands(filterCommands(all, "densidad")).map((section) => section.group),
      ["actions"],
    );
    assert.deepEqual(groupCommands([]), []);
  });
});

describe("combobox keys", () => {
  const list = commandsFor(false).slice(0, 3);

  it("moves with the arrows, wrapping at both ends", () => {
    assert.deepEqual(comboStep("ArrowDown", 0, list), { type: "move", index: 1 });
    assert.deepEqual(comboStep("ArrowDown", 2, list), { type: "move", index: 0 });
    assert.deepEqual(comboStep("ArrowUp", 0, list), { type: "move", index: 2 });
  });

  it("runs the highlighted command on Enter, and nothing when the list is empty", () => {
    assert.deepEqual(comboStep("Enter", 1, list), { type: "run", command: list[1] });
    assert.equal(comboStep("Enter", -1, []), null);
    assert.equal(comboStep("ArrowDown", -1, []), null);
  });

  it("leaves other keys (caret, typing, Home, End) to the input", () => {
    for (const key of ["a", "Home", "End", "ArrowLeft", "Tab"]) {
      assert.equal(comboStep(key, 0, list), null, key);
    }
  });
});
