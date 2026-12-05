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
