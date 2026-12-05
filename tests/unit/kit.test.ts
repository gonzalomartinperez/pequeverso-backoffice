import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { after, describe, it } from "node:test";
import ts from "@typescript/typescript6";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Native Node does not parse JSX: compile the owned kit modules, as analytics-presentation does.
const sourceRoot = new URL("../../src/", import.meta.url).href;
const hooks = registerHooks({
  load(url, context, nextLoad) {
    if (url.startsWith(sourceRoot) && url.endsWith(".tsx"))
      return {
        format: "module",
        shortCircuit: true,
        source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
          compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
        }).outputText,
      };
    return nextLoad(url, context);
  },
});
after(() => hooks.deregister());

const { OUTCOMES, StatusPill } = await import("../../src/shared/kit/status-pill.tsx");
const { Skeleton } = await import("../../src/shared/kit/skeleton.tsx");
const { KitCard } = await import("../../src/shared/kit/kit-card.tsx");
const { Kbd } = await import("../../src/shared/kit/kbd.tsx");
const { es } = await import("../../src/shared/i18n/es.ts");

const html = (node: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(node);

describe("StatusPill", () => {
  for (const outcome of OUTCOMES)
    it(`${outcome} shows a glyph and its label, never colour alone`, () => {
      const markup = html(createElement(StatusPill, { outcome }));
      assert.match(markup, /<svg[^>]*aria-hidden="true"/);
      assert.ok(markup.includes(es.operations.runs.outcome[outcome]));
      assert.ok(markup.includes(`data-outcome="${outcome}"`));
    });

  it("maps each outcome to its status tone", () => {
    const tones = {
      completed: "ok",
      failed: "critical",
      cancelled: "unknown",
      interrupted: "warn",
      refused: "plum",
    };
    for (const [outcome, tone] of Object.entries(tones))
      assert.match(
        html(createElement(StatusPill, { outcome: outcome as (typeof OUTCOMES)[number] })),
        new RegExp(`text-sys-${tone}-fg`),
      );
  });

  it("gives every outcome its own tone and glyph", () => {
    const seen = new Set(
      OUTCOMES.map(
        (o) => html(createElement(StatusPill, { outcome: o })).match(/lucide-([\w-]+)/)?.[1],
      ),
    );
    assert.equal(seen.size, OUTCOMES.length);
  });
});

describe("cn with the kit scale", () => {
  it("lets a caller override kit radii and text sizes", async () => {
    const { cn } = await import("../../src/shared/lib/cn.ts");
    assert.equal(cn("rounded-card", "rounded-none"), "rounded-none");
    assert.equal(cn("rounded-control", "rounded-lg"), "rounded-lg");
    assert.equal(cn("text-label text-sys-fg", "text-caption"), "text-sys-fg text-caption");
  });

  it("knows every generated --text-* name", async () => {
    const { cn } = await import("../../src/shared/lib/cn.ts");
    const css = readFileSync(new URL("../../src/shared/tokens/theme.css", import.meta.url), "utf8");
    const names = [...css.matchAll(/^ {2}--text-([\w-]+): var\(--sys/gm)].map((m) => m[1]);
    assert.ok(names.length > 5);
    for (const name of names) assert.equal(cn(`text-${name}`, "text-small"), "text-small", name);
  });
});

describe("Skeleton, KitCard and Kbd", () => {
  it("hides the skeleton from assistive technology and animates only when motion is safe", () => {
    const markup = html(createElement(Skeleton));
    assert.match(markup, /aria-hidden="true"/);
    assert.match(markup, /motion-safe:animate-\[pulse_1\.2s/);
    assert.doesNotMatch(markup, /(?<!motion-safe:)animate-\[pulse/);
  });

  it("renders the three card surfaces and a compact padding", () => {
    const base = html(createElement(KitCard));
    assert.match(base, /bg-sys-surface /);
    assert.match(base, /p-5/);
    assert.match(html(createElement(KitCard, { surface: "paper" })), /shadow-sys-1/);
    assert.match(html(createElement(KitCard, { surface: "inset" })), /bg-sys-surface-inset/);
    assert.match(html(createElement(KitCard, { padding: "compact" })), /p-4/);
  });

  it("renders a keyboard key element", () => {
    assert.match(html(createElement(Kbd, null, "K")), /<kbd[^>]*>K<\/kbd>/);
  });
});

const { KitButton, IconButton } = await import("../../src/shared/kit/button.tsx");
const { Checkbox, Choice, Field, Input, Select } = await import("../../src/shared/kit/field.tsx");
const { Switch } = await import("../../src/shared/kit/switch.tsx");

describe("KitButton and IconButton", () => {
  it("renders every variant and size as a native button of type button", () => {
    for (const variant of ["primary", "secondary", "ghost", "destructive", "link"] as const)
      assert.match(html(createElement(KitButton, { variant }, "x")), /<button[^>]*type="button"/);
    assert.match(html(createElement(KitButton, { size: "sm" }, "x")), /min-h-7/);
    assert.match(html(createElement(KitButton, null, "x")), /pointer-coarse:min-h-11/);
  });

  it("keeps the label in layout while loading, sets aria-busy and shows a motion-safe spinner", () => {
    const markup = html(createElement(KitButton, { loading: true }, "Guardando"));
    assert.match(markup, /aria-busy="true"/);
    assert.match(markup, /aria-disabled="true"/);
    assert.match(markup, /class="[^"]*\bopacity-0\b/);
    assert.match(markup, /motion-safe:animate-spin/);
    assert.doesNotMatch(html(createElement(KitButton, null, "x")), /aria-busy/);
  });

  it("supports the disabled state", () => {
    assert.match(
      html(createElement(KitButton, { disabled: true }, "x")),
      /<button[^>]*\sdisabled(?:=""|\s|>)/,
    );
  });

  it("names an icon-only button through aria-label", () => {
    const markup = html(createElement(IconButton, { label: "Cerrar" }, createElement("i")));
    assert.match(markup, /aria-label="Cerrar"/);
    assert.match(markup, /title="Cerrar"/);
  });
});

// Render props are passed through spreads: the children-prop lint rule targets literal children.
const renderInput = { children: (c: Parameters<typeof Input>[0]) => createElement(Input, c) };
const renderSwitch = { children: (c: Parameters<typeof Switch>[0]) => createElement(Switch, c) };

describe("Field and controls", () => {
  const render = (props: { hint?: string; error?: string }) =>
    html(createElement(Field, { label: "Nombre", ...props, ...renderInput }));

  it("links the label to the input", () => {
    const markup = render({});
    const id = markup.match(/<input[^>]*id="([^"]+)"/)?.[1];
    assert.ok(id);
    assert.match(markup, new RegExp(`<label[^>]*for="${id}"`));
    assert.doesNotMatch(markup, / aria-describedby=| aria-invalid=/);
  });

  it("describes the input by its hint and error, and announces the error", () => {
    const markup = render({ hint: "Ayuda", error: "Falta" });
    const describedBy = markup.match(/aria-describedby="([^"]+)"/)?.[1] ?? "";
    assert.equal(describedBy.split(" ").length, 2);
    for (const target of describedBy.split(" ")) assert.match(markup, new RegExp(`id="${target}"`));
    assert.match(markup, / aria-invalid="true"/);
    assert.match(markup, /role="alert"[^>]*>Falta</);
  });

  it("labels an inline choice through its control id", () => {
    const markup = html(createElement(Choice, { label: "Avisar", ...renderSwitch }));
    const id = markup.match(/<button[^>]*id="([^"]+)"/)?.[1];
    assert.match(markup, new RegExp(`<label[^>]*for="${id}"[^>]*>Avisar<`));
  });

  it("renders select, checkbox and switch with their native semantics", () => {
    assert.match(html(createElement(Select, null, createElement("option", null, "a"))), /<select/);
    assert.match(
      html(createElement(Checkbox, { defaultChecked: true })),
      /type="checkbox"[^>]*checked/,
    );
    const toggle = html(createElement(Switch, { disabled: true }));
    assert.match(toggle, /<button[^>]*role="switch"[^>]*aria-checked="false"/);
    assert.match(toggle, /<button[^>]*\sdisabled(?:=""|\s|>)/);
    assert.match(html(createElement(Switch, { defaultChecked: true })), /aria-checked="true"/);
    assert.match(html(createElement(Switch, { checked: true })), /aria-checked="true"/);
  });
});

const { hasModifier, nextIndex } = await import("../../src/shared/kit/roving.ts");
const { Tabs } = await import("../../src/shared/kit/tabs.tsx");
const { Dialog } = await import("../../src/shared/kit/dialog.tsx");
const { Menu } = await import("../../src/shared/kit/menu.tsx");
const { Tooltip } = await import("../../src/shared/kit/tooltip.tsx");
const { ToastRegion } = await import("../../src/shared/kit/toast.tsx");

describe("roving focus", () => {
  it("wraps with the arrow keys of the orientation and jumps with Home and End", () => {
    assert.equal(nextIndex("ArrowRight", 2, 3), 0);
    assert.equal(nextIndex("ArrowLeft", 0, 3), 2);
    assert.equal(nextIndex("ArrowDown", 0, 3, "vertical"), 1);
    assert.equal(nextIndex("ArrowRight", 0, 3, "vertical"), null);
    assert.equal(nextIndex("Home", 2, 5), 0);
    assert.equal(nextIndex("End", 0, 5), 4);
    assert.equal(nextIndex("a", 0, 5), null);
    assert.equal(nextIndex("ArrowRight", 0, 0), null);
    assert.equal(hasModifier({ altKey: true, ctrlKey: false, metaKey: false }), true);
    assert.equal(hasModifier({ altKey: false, ctrlKey: false, metaKey: false }), false);
  });
});

describe("Tabs, Dialog, Menu, Tooltip and ToastRegion", () => {
  const items = [
    { id: "a", label: "Uno", panel: "PA" },
    { id: "b", label: "Dos", panel: "PB" },
  ];
  const body = { children: "x" };
  const tabs = html(createElement(Tabs, { items, label: "Secciones" }));

  it("marks one tab selected and in the tab order, with labelled panels", () => {
    assert.equal((tabs.match(/role="tab"/g) ?? []).length, 2);
    assert.equal((tabs.match(/aria-selected="true"/g) ?? []).length, 1);
    assert.equal((tabs.match(/role="tab"[^>]*tabindex="0"/g) ?? []).length, 1);
    assert.equal((tabs.match(/tabindex="-1"/g) ?? []).length, 1);
    assert.equal((tabs.match(/role="tabpanel"[^>]*tabindex="0"/g) ?? []).length, 2);
    assert.match(tabs, /role="tablist"[^>]*aria-label="Secciones"/);
    const hiddenPanels = tabs.match(/role="tabpanel"[^>]*hidden/g) ?? [];
    assert.equal(hiddenPanels.length, 1);
    assert.match(tabs, /aria-labelledby="[^"]+-tab-a"/);
  });

  it("falls back to the first tab for an unknown default", () => {
    const fallback = html(createElement(Tabs, { items, label: "S", defaultId: "zzz" }));
    assert.equal((fallback.match(/aria-selected="true"/g) ?? []).length, 1);
    assert.match(fallback, /role="tab"[^>]*id="[^"]*-tab-a"[^>]*aria-selected="true"/);
  });

  it("honours the default tab", () => {
    const second = html(createElement(Tabs, { items, label: "S", defaultId: "b" }));
    assert.match(second, /role="tab"[^>]*id="[^"]*-tab-b"[^>]*aria-selected="true"/);
  });

  it("renders a dialog and a sheet named by their title, with a labelled close button", () => {
    const dialog = html(
      createElement(Dialog, {
        open: false,
        onClose: () => {},
        title: "Detalle",
        closeLabel: "Cerrar",
        ...body,
      }),
    );
    assert.match(dialog, /<dialog[^>]*aria-labelledby="([^"]+)"/);
    const id = dialog.match(/aria-labelledby="([^"]+)"/)?.[1];
    assert.match(dialog, new RegExp(`<h2 id="${id}"[^>]*>Detalle<`));
    assert.match(dialog, /aria-label="Cerrar"/);
    const sheet = html(
      createElement(Dialog, {
        open: false,
        onClose: () => {},
        title: "T",
        closeLabel: "C",
        side: "right",
        ...body,
      }),
    );
    assert.match(sheet, /data-slot="sheet"/);
    assert.match(sheet, /motion-safe:open:animate-/);
    assert.doesNotMatch(dialog, /(?<!motion-safe:)open:animate/);
  });

  it("renders the menu on the popover API with menu items out of the tab order", () => {
    const markup = html(
      createElement(Menu, {
        trigger: "Acciones",
        label: "Fila",
        items: [
          { id: "1", label: "Copiar", onSelect: () => {} },
          { id: "2", label: "Revocar", onSelect: () => {}, destructive: true },
        ],
      }),
    );
    assert.match(markup, /popovertarget="([^"]+)"/i);
    assert.match(markup, /popover="auto"/);
    assert.match(markup, /role="menu"[^>]*aria-label="Fila"/);
    assert.equal((markup.match(/role="menuitem"[^>]*tabindex="-1"/g) ?? []).length, 2);
    assert.match(markup, /text-sys-critical/);
  });

  it("links the tooltip to its control and reveals it on hover and focus only", () => {
    const render = {
      children: (d: { "aria-describedby": string }) =>
        createElement("button", { type: "button", ...d }, "B"),
    };
    const markup = html(createElement(Tooltip, { text: "Ayuda", ...render }));
    const id = markup.match(/aria-describedby="([^"]+)"/)?.[1];
    assert.match(markup, /role="tooltip"[^>]*>.*>Ayuda</);
    assert.match(markup, new RegExp(`id="${id}"`));
    assert.match(markup, /group-focus-within:opacity-100/);
    assert.doesNotMatch(markup, /data-dismissed=/);
    assert.doesNotMatch(markup, /pointer-events-none/);
    assert.match(markup, /motion-reduce:transition-none/);
  });

  it("keeps the toast region in the DOM when empty and tones each toast with a glyph", () => {
    const empty = html(createElement(ToastRegion, { items: [], dismissLabel: "x" }));
    assert.match(
      empty,
      /role="status"[^>]*aria-live="polite"[^>]*aria-atomic="false"[^>]*aria-relevant="additions"/,
    );
    const full = html(
      createElement(ToastRegion, {
        dismissLabel: "Descartar",
        onDismiss: () => {},
        items: [
          { id: "1", tone: "ok", message: "Hecho" },
          { id: "2", tone: "critical", message: "Falló" },
        ],
      }),
    );
    assert.equal((full.match(/data-slot="toast"/g) ?? []).length, 2);
    assert.match(full, /data-tone="critical"/);
    assert.equal((full.match(/aria-label="Descartar"/g) ?? []).length, 2);
    assert.equal((full.match(/<svg[^>]*aria-hidden="true"/g) ?? []).length, 4);
  });
});
