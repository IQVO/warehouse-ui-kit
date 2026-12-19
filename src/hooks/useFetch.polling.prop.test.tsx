import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as fc from "fast-check";
import { act, renderHook } from "@testing-library/react";
import { FetchError, useFetch } from "./useFetch";
import type { FetchState, UseFetchOptions } from "./useFetch";
import { fcParams, PROP_TIMEOUT_MS } from "../test/fc";
import { modelCoverage } from "../test/modelCoverage";

/* ---- model-based: polling, tab visibility and the `enabled` switch -------
 * The contract under test (useFetch.ts, UseFetchOptions):
 * - `pollMs` unset or 0: one request on mount, never a timer, no visibility listener.
 * - `pollMs` set: one interval of exactly `pollMs` while the hook is active; with `pauseWhenHidden` (default on)
 *   it is not running while the tab is hidden, and becoming visible again fetches at once and restarts it.
 * - `enabled: false` stops the timer and the listener without unmounting; `enabled: true` fetches at once.
 * - a failed poll keeps the last good data (`stale`), a later good one replaces it; `lastUpdatedAt` is the clock
 *   time of the last success.
 * Timers and Date are faked (setTimeout stays real, React and RTL need it); every fetch answers at once with the
 * call number as body, so each command ends settled and the model only needs counts and times. */

const URL_UNDER_TEST = "/poll";

interface Model {
  now: number;
  pollMs: number | undefined;
  pause: boolean;
  visible: boolean;
  enabled: boolean;
  intervalStart: number | null; // clock time the running interval was started, null = no interval
  calls: number;
  serverOk: boolean;
  data: number | null; // call number of the last good answer
  error: boolean;
  lastUpdatedAt: number | null;
}

interface Real {
  result: { current: FetchState<unknown> };
  rerender: (props: { enabled: boolean }) => void;
  calls: { url: string; signal: AbortSignal | undefined }[];
  setVisible: (v: boolean) => void;
  server: { ok: boolean };
}

type Cmd = fc.AsyncCommand<Model, Real, false>;

const polling = (m: Readonly<Model>): boolean => !!m.pollMs;
const listening = (m: Readonly<Model>): boolean => m.enabled && polling(m) && m.pause;

/** One request issued by the hook at the model's current clock. */
function call(m: Model): void {
  m.calls += 1;
  if (m.serverOk) {
    m.data = m.calls;
    m.error = false;
    m.lastUpdatedAt = m.now;
  } else {
    m.error = true;
  }
}

/** The hook (re)activates: fetch now, start the interval unless paused by a hidden tab. */
function activate(m: Model): void {
  call(m);
  if (polling(m) && !(m.pause && !m.visible)) m.intervalStart = m.now;
}

async function flush(): Promise<void> {
  await act(async () => {});
}

function check(m: Model, real: Real): void {
  const s = real.result.current;
  expect(real.calls.length).toBe(m.calls);
  for (const c of real.calls) expect(c.url).toBe(URL_UNDER_TEST);
  expect(vi.getTimerCount()).toBe(m.intervalStart === null ? 0 : 1);
  expect(s.data).toStrictEqual(m.data === null ? null : { n: m.data });
  expect(s.error !== null).toBe(m.error);
  if (m.error) {
    expect(s.error).toBeInstanceOf(FetchError);
    expect((s.error as FetchError).status).toBe(503);
    expect((s.error as FetchError).url).toBe(URL_UNDER_TEST);
  }
  expect(s.stale).toBe(m.data !== null && m.error);
  expect(s.lastUpdatedAt).toBe(m.lastUpdatedAt);
  // every command ends settled: nothing is in flight
  expect(s.loading).toBe(false);
  expect(s.refreshing).toBe(false);
}

class AdvanceCmd implements Cmd {
  readonly ms: number;
  constructor(ms: number) {
    this.ms = ms;
  }
  check = (): boolean => true;
  async run(m: Model, real: Real): Promise<void> {
    await act(async () => {
      vi.advanceTimersByTime(this.ms);
    });
    await flush();
    const before = m.now;
    m.now += this.ms;
    if (m.intervalStart !== null && m.pollMs) {
      const fired =
        Math.floor((m.now - m.intervalStart) / m.pollMs) - Math.floor((before - m.intervalStart) / m.pollMs);
      // intermediate ticks are superseded by the last one; the server answer is the same for all of them
      for (let i = 0; i < fired; i++) call(m);
    }
    check(m, real);
  }
  toString = (): string => `advance(${this.ms}ms)`;
}

class VisibilityCmd implements Cmd {
  readonly visible: boolean;
  constructor(visible: boolean) {
    this.visible = visible;
  }
  check = (): boolean => true;
  async run(m: Model, real: Real): Promise<void> {
    await act(async () => {
      real.setVisible(this.visible);
    });
    await flush();
    m.visible = this.visible;
    if (listening(m)) {
      if (this.visible) {
        call(m);
        if (m.intervalStart === null) m.intervalStart = m.now;
      } else {
        m.intervalStart = null;
      }
    }
    check(m, real);
  }
  toString = (): string => (this.visible ? "show tab" : "hide tab");
}

class EnabledCmd implements Cmd {
  readonly enabled: boolean;
  constructor(enabled: boolean) {
    this.enabled = enabled;
  }
  check = (): boolean => true;
  async run(m: Model, real: Real): Promise<void> {
    await act(async () => {
      real.rerender({ enabled: this.enabled });
    });
    await flush();
    if (this.enabled !== m.enabled) {
      m.enabled = this.enabled;
      if (this.enabled) activate(m);
      else m.intervalStart = null;
    }
    check(m, real);
  }
  toString = (): string => `enabled=${this.enabled}`;
}

class RefetchCmd implements Cmd {
  check = (): boolean => true;
  async run(m: Model, real: Real): Promise<void> {
    await act(async () => {
      real.result.current.refetch();
    });
    await flush();
    call(m); // a manual refetch works even while disabled or hidden, and never touches the interval
    check(m, real);
  }
  toString = (): string => "refetch";
}

class ServerCmd implements Cmd {
  readonly ok: boolean;
  constructor(ok: boolean) {
    this.ok = ok;
  }
  check = (m: Readonly<Model>): boolean => m.serverOk !== this.ok;
  async run(m: Model, real: Real): Promise<void> {
    real.server.ok = this.ok;
    m.serverOk = this.ok;
    check(m, real);
  }
  toString = (): string => (this.ok ? "server up" : "server down");
}

const coverage = modelCoverage();

const commandsFor = (pollMs: number | undefined) =>
  fc.commands(
    [
      coverage.countedAsync(
        "advance",
        fc
          .oneof(
            fc.constantFrom(0, 1, (pollMs ?? 1000) - 1, pollMs ?? 1000, (pollMs ?? 1000) + 1),
            fc.integer({ min: 0, max: 4 * (pollMs ?? 1000) }),
          )
          .map((ms) => new AdvanceCmd(ms)),
      ),
      coverage.countedAsync("visibility", fc.boolean().map((v) => new VisibilityCmd(v))),
      coverage.countedAsync("enabled", fc.boolean().map((v) => new EnabledCmd(v))),
      coverage.countedAsync("refetch", fc.constant(new RefetchCmd())),
      coverage.countedAsync("server", fc.boolean().map((v) => new ServerCmd(v))),
    ],
    { maxCommands: 30 },
  );

const scenario = fc
  .record({
    pollMs: fc.constantFrom<number | undefined>(undefined, 0, 1, 250, 1000, 5000),
    pause: fc.boolean(),
    pauseExplicit: fc.boolean(),
    visible: fc.boolean(),
    serverOk: fc.boolean(),
  })
  .chain((s) => fc.tuple(fc.constant(s), commandsFor(s.pollMs || undefined)));

describe("useFetch: model-based (polling / tab visibility / enabled)", () => {
  let visibility: "visible" | "hidden" = "visible";

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"], now: 0 });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, "visibilityState");
  });

  it(
    "requests, timers and state always equal the model",
    async () => {
      await fc.assert(
        fc.asyncProperty(scenario, async ([s, cmds]) => {
          vi.setSystemTime(0);
          visibility = s.visible ? "visible" : "hidden";
          const real: Real = {
            result: { current: undefined as unknown as FetchState<unknown> },
            rerender: () => {},
            calls: [],
            setVisible: (v) => {
              visibility = v ? "visible" : "hidden";
              document.dispatchEvent(new Event("visibilitychange"));
            },
            server: { ok: s.serverOk },
          };
          vi.stubGlobal(
            "fetch",
            vi.fn(async (url: string, init?: RequestInit) => {
              real.calls.push({ url, signal: init?.signal ?? undefined });
              const n = real.calls.length;
              const ok = real.server.ok;
              return {
                ok,
                status: ok ? 200 : 503,
                statusText: ok ? "OK" : "Service Unavailable",
                json: async () => ({ n }),
              } as Response;
            }),
          );
          // `pauseWhenHidden` omitted must behave as `true` (the documented default)
          const opts = (enabled: boolean): UseFetchOptions =>
            s.pauseExplicit || !s.pause
              ? { pollMs: s.pollMs, enabled, pauseWhenHidden: s.pause }
              : { pollMs: s.pollMs, enabled };
          const hook = renderHook(({ enabled }) => useFetch<unknown>(URL_UNDER_TEST, opts(enabled)), {
            initialProps: { enabled: true },
          });
          real.result = hook.result;
          real.rerender = hook.rerender;
          const model: Model = {
            now: 0,
            pollMs: s.pollMs || undefined,
            pause: s.pause,
            visible: s.visible,
            enabled: true,
            intervalStart: null,
            calls: 0,
            serverOk: s.serverOk,
            data: null,
            error: false,
            lastUpdatedAt: null,
          };
          try {
            await flush();
            activate(model);
            check(model, real);
            await fc.asyncModelRun(() => ({ model, real }), cmds);
            if (model.intervalStart !== null) coverage.note("state: interval running at the end");
            if (model.data !== null && model.error) coverage.note("state: stale");
            if (model.calls > 3) coverage.note("state: more than 3 requests");
            if (!model.visible && listening(model)) coverage.note("state: paused by a hidden tab");
          } finally {
            hook.unmount();
          }
          // unmount stops the timer and aborts the last request
          expect(vi.getTimerCount()).toBe(0);
          expect(real.calls.at(-1)?.signal?.aborted).toBe(true);
        }),
        fcParams(),
      );
      coverage.expectReached([
        "cmd: advance",
        "cmd: visibility",
        "cmd: enabled",
        "cmd: refetch",
        "cmd: server",
        "state: interval running at the end",
        "state: stale",
        "state: more than 3 requests",
        "state: paused by a hidden tab",
      ]);
    },
    PROP_TIMEOUT_MS,
  );
});
