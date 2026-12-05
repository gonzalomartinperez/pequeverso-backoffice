import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  breadcrumbs,
  DESTINATIONS,
  destinationsFor,
  isCurrent,
} from "../../src/features/auth/presentation/shell/nav-model.ts";

describe("shell navigation model", () => {
  it("lists the six destinations in the standard order; only Accesos is owner-only", () => {
    assert.deepEqual(
      DESTINATIONS.map((item) => item.href),
      [
        "/panel",
        "/panel/ejecuciones",
        "/panel/consumo",
        "/panel/analitica",
        "/panel/catalogo",
        "/panel/accesos",
      ],
    );
    assert.deepEqual(
      DESTINATIONS.filter((item) => item.owner).map((item) => item.label),
      ["Accesos"],
    );
    assert.equal(destinationsFor(true).length, 6);
    assert.equal(destinationsFor(false).length, 5);
    assert.ok(destinationsFor(false).every((item) => item.href !== "/panel/accesos"));
  });

  it("marks a destination current for itself and its children, never /panel for others", () => {
    assert.equal(isCurrent("/panel", "/panel"), true);
    assert.equal(isCurrent("/panel/consumo", "/panel"), false);
    assert.equal(isCurrent("/panel/ejecuciones/abc", "/panel/ejecuciones"), true);
    assert.equal(isCurrent("/panel/ejecuciones-x", "/panel/ejecuciones"), false);
  });

  it("never marks Resumen as the page for an unknown path", () => {
    for (const path of ["/panel/inexistente", "/panel/x/y", "/otra"]) {
      const trail = breadcrumbs(path);
      assert.equal(trail[0]?.label, "Resumen");
      assert.notEqual(trail[0]?.href, null, path);
      assert.equal(trail.at(-1)?.label, "Página no disponible", path);
    }
  });

  it("builds breadcrumbs whose last crumb is not a link", () => {
    for (const path of [
      "/panel",
      "/panel/cuenta",
      "/panel/ejecuciones",
      "/panel/ejecuciones/run_1",
      "/panel/accesos/auditoria",
      "/panel/consumo/",
    ]) {
      const trail = breadcrumbs(path);
      assert.equal(trail.at(-1)?.href, null, path);
      assert.ok(
        trail.slice(0, -1).every((crumb) => crumb.href !== null),
        path,
      );
    }
    assert.deepEqual(
      breadcrumbs("/panel/ejecuciones/run_1").map((crumb) => crumb.label),
      ["Resumen", "Ejecuciones", "Detalle"],
    );
    assert.deepEqual(
      breadcrumbs("/panel/accesos/auditoria").map((crumb) => crumb.label),
      ["Resumen", "Accesos", "Auditoría"],
    );
    assert.deepEqual(
      breadcrumbs("/panel/cuenta").map((crumb) => crumb.label),
      ["Resumen", "Cuenta"],
    );
    assert.deepEqual(
      breadcrumbs("/panel").map((crumb) => crumb.label),
      ["Resumen"],
    );
  });
});
