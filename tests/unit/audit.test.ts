import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AuditEntry } from "../../src/features/auth/application/ports.ts";
import {
  AUDIT_ACTIONS,
  auditBounds,
  auditCsv,
  auditQuery,
  csvCell,
  isFiltered,
  NO_FILTER,
  paramsOf,
  parseAuditFilter,
} from "../../src/features/auth/domain/audit.ts";
import { sessionRowView } from "../../src/features/auth/presentation/access/access-model.ts";
import {
  auditRowView,
  csvRows,
  exportResponse,
  nameOf,
} from "../../src/features/auth/presentation/access/audit-model.ts";

describe("parseAuditFilter", () => {
  it("reads known fields and lower-cases who", () => {
    assert.deepEqual(
      parseAuditFilter({
        accion: "member_removed",
        quien: "  Ana@Example.TEST ",
        desde: "2026-11-01",
        hasta: "2026-11-30",
      }),
      { action: "member_removed", who: "ana@example.test", from: "2026-11-01", to: "2026-11-30" },
    );
  });

  it("drops anything unknown, malformed or impossible instead of failing", () => {
    assert.deepEqual(
      parseAuditFilter({
        accion: "drop table",
        quien: "   ",
        desde: "2026-02-30",
        hasta: "01/12/2026",
      }),
      NO_FILTER,
    );
    assert.deepEqual(
      parseAuditFilter({ accion: ["invitation_created", "x"] }).action,
      "invitation_created",
    );
    assert.equal(parseAuditFilter({ quien: "a".repeat(400) }).who?.length, 254);
    for (const action of AUDIT_ACTIONS)
      assert.equal(parseAuditFilter({ accion: action }).action, action);
  });

  it("strips control characters from who and keeps dates to a sane range", () => {
    assert.equal(parseAuditFilter({ quien: "a\u0000b\n@x" }).who, "ab@x");
    assert.equal(parseAuditFilter({ quien: "\u0000\u0007" }).who, null);
    assert.equal(parseAuditFilter({ desde: "2000-01-01" }).from, "2000-01-01");
    assert.equal(parseAuditFilter({ desde: "1999-12-31" }).from, null);
    assert.equal(parseAuditFilter({ hasta: "2999-12-31" }).to, "2999-12-31");
    assert.equal(parseAuditFilter({ hasta: "3000-01-01" }).to, null);
    assert.equal(parseAuditFilter({ hasta: "9999-12-31" }).to, null);
  });

  it("reads the first value of a repeated parameter, like the page", () => {
    const params = paramsOf(
      new URLSearchParams("accion=member_removed&accion=invitation_created&quien=a&quien=b"),
    );
    assert.deepEqual(params, {
      accion: ["member_removed", "invitation_created"],
      quien: ["a", "b"],
    });
    assert.deepEqual(parseAuditFilter(params), {
      ...NO_FILTER,
      action: "member_removed",
      who: "a",
    });
  });

  it("drops control characters at their exact boundary and keeps the space", () => {
    assert.equal(parseAuditFilter({ quien: "a\u001fb" }).who, "ab");
    assert.equal(parseAuditFilter({ quien: "a\u007fb" }).who, "ab");
    assert.equal(parseAuditFilter({ quien: "a\u0020b" }).who, "a b");
    assert.equal(parseAuditFilter({ quien: "a\u0021b" }).who, "a!b");
    assert.equal(parseAuditFilter({ quien: "a\u007eb" }).who, "a~b");
  });

  it("anchors the day pattern", () => {
    for (const bad of ["x2026-12-05", "2026-12-05x", "2026-12-050", "02026-12-05", "2026-12-05\n"])
      assert.equal(parseAuditFilter({ desde: bad, hasta: bad }).from, null, bad);
  });

  it("knows when it is filtered", () => {
    assert.equal(isFiltered(NO_FILTER), false);
    assert.equal(isFiltered({ ...NO_FILTER, who: "a" }), true);
    assert.equal(isFiltered({ ...NO_FILTER, action: "member_removed" }), true);
    assert.equal(isFiltered({ ...NO_FILTER, from: "2026-01-01" }), true);
    assert.equal(isFiltered({ ...NO_FILTER, to: "2026-01-01" }), true);
  });
});

describe("auditBounds and auditQuery", () => {
  it("makes the range inclusive of the last day", () => {
    const { from, until } = auditBounds({ ...NO_FILTER, from: "2026-11-30", to: "2026-11-30" });
    assert.equal(from?.toISOString(), "2026-11-30T00:00:00.000Z");
    assert.equal(until?.toISOString(), "2026-12-01T00:00:00.000Z");
    assert.deepEqual(auditBounds(NO_FILTER), { from: null, until: null });
  });

  it("round-trips the filter and cursor through a query string", () => {
    const filter = parseAuditFilter({
      accion: "member_removed",
      quien: "a b&c",
      desde: "2026-11-01",
    });
    const query = auditQuery(filter, "1700000000000.abc");
    assert.deepEqual(parseAuditFilter(Object.fromEntries(new URLSearchParams(query))), filter);
    assert.match(query, /cursor=1700000000000\.abc/);
    assert.equal(auditQuery(NO_FILTER), "");
    const all = auditQuery(
      { action: "member_removed", who: "a@b.co", from: "2026-01-02", to: "2026-03-04" },
      "c.1",
    );
    assert.equal(
      all,
      "?accion=member_removed&quien=a%40b.co&desde=2026-01-02&hasta=2026-03-04&cursor=c.1",
    );
    assert.equal(auditQuery({ ...NO_FILTER, to: "2026-03-04" }), "?hasta=2026-03-04");
    assert.equal(auditQuery({ ...NO_FILTER, from: "2026-03-04" }), "?desde=2026-03-04");
  });
});

describe("CSV export", () => {
  it("neutralises formula starters, quotes and doubles quotes", () => {
    for (const start of ["=", "+", "-", "@", "\t", "\r", "\n"])
      assert.equal(csvCell(`${start}cmd`), `"'${start}cmd"`);
    assert.equal(csvCell('say "hi", ok'), '"say ""hi"", ok"');
    assert.equal(csvCell("plain"), '"plain"');
    assert.equal(csvCell(""), '""');
    assert.equal(csvCell("a=b"), '"a=b"');
  });

  it("neutralises a formula behind leading whitespace, quotes or apostrophes", () => {
    for (const value of [" =1+1", "  @SUM(A1)", '"=1', "'=1", ' "\t-2', "\u00a0+1"])
      assert.equal(csvCell(value), `"'${value.replaceAll('"', '""')}"`, JSON.stringify(value));
    for (const value of ["a =1", "x-y", "1+1", "e-mail=a", " plain ", "'ok"])
      assert.equal(csvCell(value), `"${value}"`, JSON.stringify(value));
  });

  it("writes a header and CRLF rows with ids and an empty actor id for the system", () => {
    const csv = auditCsv([
      {
        at: new Date("2026-11-22T10:00:00.123Z"),
        action: "invitation_accepted",
        actor: "=HYPERLINK(1)",
        subject: "new@example.test",
        actorId: null,
        subjectId: "inv-1",
      },
    ]);
    assert.equal(
      csv,
      '\ufeff"at_utc","action","actor","subject","actor_id","subject_id"\r\n"2026-11-22T10:00:00.123Z","invitation_accepted","\'=HYPERLINK(1)","new@example.test","","inv-1"\r\n',
    );
    assert.equal(auditCsv([]).split("\r\n").length, 2);
    const note = auditCsv([
      { at: null, action: "truncated", actor: "x", subject: "", actorId: null, subjectId: "" },
    ]).split("\r\n");
    assert.equal(note[1], '"","truncated","x","","",""');
    assert.ok(auditCsv([]).startsWith("\ufeff"));
  });
});

const entry = (overrides: Partial<AuditEntry>): AuditEntry => ({
  id: "e-1",
  action: "invitation_created",
  at: new Date("2026-11-22T10:00:00Z"),
  actorId: "u-1",
  actorEmail: "owner@example.test",
  subjectId: "inv-1",
  subjectEmail: "new@example.test",
  ...overrides,
});

describe("audit rows", () => {
  it("resolves names, and says so when an account is gone or the system acted", () => {
    assert.equal(nameOf(null), "cuenta eliminada");
    assert.equal(
      auditRowView(entry({})).sentence,
      "owner@example.test creó una invitación para new@example.test",
    );
    assert.equal(
      auditRowView(entry({ action: "member_removed", subjectEmail: null })).sentence,
      "owner@example.test quitó el acceso de cuenta eliminada",
    );
    assert.equal(
      auditRowView(entry({ action: "invitation_accepted", actorId: null, actorEmail: null })).actor,
      "el sistema",
    );
    assert.equal(auditRowView(entry({ actorEmail: null })).actor, "cuenta eliminada");
    for (const action of AUDIT_ACTIONS) assert.ok(auditRowView(entry({ action })).action);
  });

  it("feeds the CSV with the same names plus ids", () => {
    const [row] = csvRows([entry({ actorEmail: null })]);
    assert.equal(row?.actor, "cuenta eliminada");
    assert.equal(row?.action, "invitation_created");
    assert.equal(row?.subjectId, "inv-1");
  });
});

describe("sessionRowView", () => {
  const now = new Date("2026-11-22T12:00:00Z");
  it("describes the device and shows only the network prefix", () => {
    const view = sessionRowView(
      {
        id: "s-1",
        browser: "Safari",
        system: "macOS",
        network: "203.0.113.0/24",
        lastSeenAt: new Date("2026-11-22T09:00:00Z"),
        current: true,
      },
      now,
    );
    assert.equal(view.device, "Safari en macOS");
    assert.equal(view.network, "Red 203.0.113.0/24");
    assert.equal(view.lastActive, "Activa hace 3 h");
    assert.equal(view.current, true);
  });

  it("falls back honestly when the agent or the network is unknown", () => {
    const base = { id: "s", lastSeenAt: now, current: false };
    assert.equal(
      sessionRowView({ ...base, browser: null, system: null, network: null }, now).device,
      "Dispositivo desconocido",
    );
    assert.equal(
      sessionRowView({ ...base, browser: "Firefox", system: null, network: null }, now).device,
      "Firefox",
    );
    assert.equal(
      sessionRowView({ ...base, browser: null, system: "Linux", network: null }, now).device,
      "Linux",
    );
    assert.equal(
      sessionRowView({ ...base, browser: null, system: null, network: null }, now).network,
      "Red no disponible",
    );
  });
});

describe("exportResponse", () => {
  const entry = {
    id: "1",
    at: new Date("2026-12-05T10:00:00Z"),
    action: "member_removed" as const,
    actorId: "a",
    subjectId: "s",
    actorEmail: "a@example.test",
    subjectEmail: "=cmd@example.test",
  };

  it("refuses without a body and never caches", () => {
    const response = exportResponse({ ok: false, reason: "forbidden" }, "2026-12-05");
    assert.equal(response.status, 403);
    assert.equal(response.headers.get("cache-control"), "no-store");
  });

  it("names the file by day and neutralises formulas", async () => {
    const response = exportResponse({ ok: true, entries: [entry], truncated: false }, "2026-12-05");
    assert.equal(response.headers.get("content-type"), "text/csv; charset=utf-8");
    assert.equal(
      response.headers.get("content-disposition"),
      'attachment; filename="auditoria-2026-12-05.csv"',
    );
    assert.equal(response.headers.get("x-audit-truncated"), "false");
    const text = await response.text();
    assert.match(text, /"'=cmd@example\.test"/);
    assert.equal(text.includes("truncated"), false);
  });

  it("closes a truncated file with a note row", async () => {
    const response = exportResponse({ ok: true, entries: [entry], truncated: true }, "2026-12-05");
    assert.equal(response.headers.get("x-audit-truncated"), "true");
    const lines = (await response.text()).trimEnd().split("\r\n");
    assert.equal(lines.length, 3);
    assert.match(lines.at(-1) ?? "", /^"","truncated","Exportación incompleta/);
  });
});
