// Preloaded into the stack processes by scripts/visual.sh (`node --import`): every `new Date()` and
// `Date.now()` on the server, the mock API and the fake identity provider return one instant, so
// relative ages ("hace 2 min"), budget months and generated-at stamps never depend on when the
// run happens. Timers are untouched. Never loaded outside the visual run.
const frozen = Date.parse(process.env.VISUAL_FROZEN_NOW ?? "2027-01-15T12:00:00.000Z");
const RealDate = Date;

class FrozenDate extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length === 0) super(frozen);
    else super(...(args as [number]));
  }
  static override now(): number {
    return frozen;
  }
}

// Own copies of the inherited statics: Next.js re-wraps `Date` by copying its own properties, so
// `Date.UTC` and `Date.parse` must exist on the class itself, not only on its prototype chain.
for (const key of ["UTC", "parse"] as const)
  Object.defineProperty(FrozenDate, key, {
    value: RealDate[key],
    writable: true,
    configurable: true,
  });

globalThis.Date = FrozenDate as DateConstructor;
