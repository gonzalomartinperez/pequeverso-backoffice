import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  goDestination,
  handleKey,
  isComposing,
  isTypingTarget,
  type KeyContext,
  type KeyEventLike,
  nextDensity,
  nextTheme,
  OPEN_OVERLAY_SELECTOR,
  type Pending,
  paletteHint,
  SEQUENCE_TIMEOUT_MS,
  shortcutsFor,
} from "../../src/features/auth/presentation/shell/shortcut-model.ts";

const base: KeyContext = {
  owner: true,
  singleKeys: true,
  typing: false,
  modalOpen: false,
  paletteOpen: false,
};
const press = (key: string, extra: Partial<KeyEventLike> = {}): KeyEventLike => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...extra,
});
const run = (
  key: string,
  extra: Partial<KeyEventLike> = {},
  context: Partial<KeyContext> = {},
  pending: Pending = null,
  now = 1000,
) => handleKey(pending, press(key, extra), { ...base, ...context }, now);

describe("single keys", () => {
  it("maps each plain key to its action and consumes it", () => {
    const expected = {
      "/": "palette",
      "?": "help",
      "[": "rail",
      t: "theme",
      d: "density",
      r: "refresh",
    } as const;
    for (const [key, type] of Object.entries(expected)) {
      const result = run(key, key === "?" ? { shiftKey: true } : {});
      assert.deepEqual(result.action, { type }, key);
      assert.equal(result.consume, true, key);
    }
  });

  it("ignores unknown keys and shifted letters", () => {
    assert.equal(run("x").action, null);
    assert.equal(run("T", { shiftKey: true }).action, null);
    assert.equal(run("Enter").consume, false);
  });

  it("accepts a letter with Caps Lock (uppercase without Shift)", () => {
    assert.deepEqual(run("T").action, { type: "theme" });
  });

  it("does nothing while typing, with a dialog or menu open, or with a modifier held", () => {
    for (const context of [{ typing: true }, { modalOpen: true }]) {
      assert.equal(run("t", {}, context).action, null);
      assert.equal(run("/", {}, context).action, null);
      assert.equal(run("g", {}, context).pending, null);
    }
    for (const modifier of ["ctrlKey", "metaKey", "altKey"] as const) {
      const result = run("t", { [modifier]: true });
      assert.equal(result.action, null);
      assert.equal(result.consume, false);
    }
  });

  it("ignores auto-repeat and keeps the pending prefix", () => {
    assert.equal(run("t", { repeat: true }).action, null);
    const pending = { at: 900 };
    assert.deepEqual(run("t", { repeat: true }, {}, pending).pending, pending);
  });

  it("ignores IME composition", () => {
    assert.equal(run("t", { isComposing: true }).action, null);
    assert.equal(run("Process").action, null);
  });

  it("leaves a pending prefix alone when only a modifier key is pressed", () => {
    const pending = { at: 900 };
    assert.deepEqual(run("Shift", { shiftKey: true }, {}, pending).pending, pending);
  });
});

describe("single-key preference and input methods", () => {
  it("with single keys off only Ctrl/Cmd+K is honoured", () => {
    for (const key of ["t", "d", "r", "[", "/", "g"]) {
      const result = run(key, {}, { singleKeys: false });
      assert.equal(result.action, null, key);
      assert.equal(result.pending, null, key);
    }
    assert.equal(run("?", { shiftKey: true }, { singleKeys: false }).action, null);
    assert.deepEqual(run("k", { ctrlKey: true }, { singleKeys: false }).action, {
      type: "palette",
    });
    assert.equal(run("e", {}, { singleKeys: false }, { at: 1000 }, 1100).action, null);
  });

  it("AltGraph types a character: `[` still works (Windows reports Ctrl+Alt with it)", () => {
    const altGraph = {
      ctrlKey: true,
      altKey: true,
      getModifierState: (name: string) => name === "AltGraph",
    };
    assert.deepEqual(run("[", altGraph).action, { type: "rail" });
    assert.deepEqual(run("[", { altKey: true, getModifierState: () => true }).action, {
      type: "rail",
    });
    // A real Alt (no AltGraph) is still a modifier.
    assert.equal(run("[", { altKey: true, getModifierState: () => false }).action, null);
    // AltGr+K is a character, not the palette shortcut.
    assert.equal(run("k", altGraph).action, null);
  });

  it("keyCode 229 and Process mean an IME is composing", () => {
    assert.equal(run("t", { keyCode: 229 }).action, null);
    assert.equal(isComposing({ key: "a", keyCode: 229 }), true);
    assert.equal(isComposing({ key: "Process" }), true);
    assert.equal(isComposing({ key: "a", isComposing: true }), true);
    assert.equal(isComposing({ key: "a", keyCode: 65 }), false);
  });
});

describe("Ctrl/Cmd+K", () => {
  it("opens the palette with Ctrl or Cmd, even while typing", () => {
    for (const modifier of ["ctrlKey", "metaKey"] as const) {
      const result = run("k", { [modifier]: true }, { typing: true });
      assert.deepEqual(result.action, { type: "palette" });
      assert.equal(result.consume, true);
    }
    assert.deepEqual(run("K", { ctrlKey: true }).action, { type: "palette" });
  });

  it("toggles from inside the palette but yields to any other open dialog", () => {
    assert.deepEqual(run("k", { ctrlKey: true }, { modalOpen: true, paletteOpen: true }).action, {
      type: "palette",
    });
    const other = run("k", { ctrlKey: true }, { modalOpen: true });
    assert.equal(other.action, null);
    assert.equal(other.consume, false);
  });

  it("ignores key repeat but still blocks the browser default", () => {
    const result = run("k", { ctrlKey: true, repeat: true });
    assert.equal(result.action, null);
    assert.equal(result.consume, true);
  });

  it("does not take Ctrl+Shift+K or Ctrl+Alt+K", () => {
    assert.equal(run("k", { ctrlKey: true, shiftKey: true }).action, null);
    assert.equal(run("k", { ctrlKey: true, altKey: true }).action, null);
  });
});

describe("g sequences", () => {
  const go = {
    r: "/panel",
    e: "/panel/ejecuciones",
    c: "/panel/consumo",
    a: "/panel/analitica",
    k: "/panel/catalogo",
    s: "/panel/accesos",
  };

  it("g then a destination key opens it", () => {
    for (const [key, href] of Object.entries(go)) {
      const first = run("g");
      assert.deepEqual(first.pending, { at: 1000 });
      assert.equal(first.action, null);
      const second = run(key, {}, {}, first.pending, 1500);
      assert.deepEqual(second.action, { type: "go", href }, key);
      assert.equal(second.pending, null);
    }
  });

  it("the second key does not also fire its single-key meaning", () => {
    assert.deepEqual(run("r", {}, {}, { at: 1000 }, 1100).action, { type: "go", href: "/panel" });
  });

  it("expires after 1.2 s: the key is then a plain key again", () => {
    const edge = run("e", {}, {}, { at: 1000 }, 1000 + SEQUENCE_TIMEOUT_MS);
    assert.deepEqual(edge.action, { type: "go", href: "/panel/ejecuciones" });
    const late = run("r", {}, {}, { at: 1000 }, 1000 + SEQUENCE_TIMEOUT_MS + 1);
    assert.deepEqual(late.action, { type: "refresh" });
  });

  it("a wrong second key cancels without firing a single-key shortcut", () => {
    const result = run("t", {}, {}, { at: 1000 }, 1100);
    assert.equal(result.action, null);
    assert.equal(result.pending, null);
  });

  it("g again restarts the prefix", () => {
    assert.deepEqual(run("g", {}, {}, { at: 1000 }, 1500).pending, { at: 1500 });
  });

  it("a viewer cannot reach Accesos, and the sequence just ends", () => {
    const result = run("s", {}, { owner: false }, { at: 1000 }, 1100);
    assert.equal(result.action, null);
    assert.equal(result.pending, null);
    assert.equal(goDestination("s", false), null);
    assert.equal(goDestination("s", true)?.href, "/panel/accesos");
    assert.equal(goDestination("z", true), null);
  });

  it("a held modifier or open dialog drops the prefix", () => {
    assert.equal(run("e", { ctrlKey: true }, {}, { at: 1000 }, 1100).action, null);
    assert.equal(run("e", {}, { modalOpen: true }, { at: 1000 }, 1100).pending, null);
  });
});

describe("typing target", () => {
  it("is true for text controls and editable content only", () => {
    assert.equal(isTypingTarget({ tagName: "INPUT" }), true);
    assert.equal(isTypingTarget({ tagName: "textarea" }), true);
    assert.equal(isTypingTarget({ tagName: "SELECT" }), true);
    assert.equal(isTypingTarget({ tagName: "DIV", isContentEditable: true }), true);
    assert.equal(isTypingTarget({ tagName: "BUTTON" }), false);
    assert.equal(isTypingTarget({}), false);
    assert.equal(isTypingTarget(null), false);
  });
});

describe("help table and cycles", () => {
  it("lists Accesos only for the owner and every key once", () => {
    const owner = shortcutsFor(true);
    const viewer = shortcutsFor(false);
    assert.ok(owner.some((entry) => entry.id === "go-access"));
    assert.ok(viewer.every((entry) => entry.id !== "go-access"));
    assert.equal(owner.length - viewer.length, 1);
    const keys = owner.map((entry) => entry.keys.join(" "));
    assert.equal(new Set(keys).size, keys.length);
    assert.ok(owner.some((entry) => entry.keys.join("") === "?"));
  });

  it("cycles theme and flips density", () => {
    assert.equal(nextTheme("system"), "light");
    assert.equal(nextTheme("light"), "dark");
    assert.equal(nextTheme("dark"), "system");
    assert.equal(nextDensity("comfortable"), "compact");
    assert.equal(nextDensity("compact"), "comfortable");
  });
});

describe("trigger hint", () => {
  it("says Command on Apple systems and Ctrl elsewhere", () => {
    assert.equal(paletteHint(true), "⌘K");
    assert.equal(paletteHint(false), "Ctrl K");
    assert.match(OPEN_OVERLAY_SELECTOR, /dialog\[open\]/);
  });
});
