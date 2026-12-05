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
      refused: "info",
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
    assert.match(html(createElement(KitCard, { surface: "paper" })), /shadow-sm/);
    assert.match(html(createElement(KitCard, { surface: "inset" })), /bg-sys-surface-inset/);
    assert.match(html(createElement(KitCard, { padding: "compact" })), /p-4/);
  });

  it("renders a keyboard key element", () => {
    assert.match(html(createElement(Kbd, null, "K")), /<kbd[^>]*>K<\/kbd>/);
  });
});
