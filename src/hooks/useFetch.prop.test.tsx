import { afterEach, beforeEach, describe, expect, vi } from "vitest";
import { it } from "@fast-check/vitest";
import * as fc from "fast-check";
import { act, renderHook } from "@testing-library/react";
import { FetchError, useFetch } from "./useFetch";
import type { FetchState } from "./useFetch";
import { fcParams, PROP_TIMEOUT_MS } from "../test/fc";

const params = fcParams();

type Payload = Exclude<fc.JsonValue, null>;
// null is excluded on purpose: `data: null` is the "nothing yet" sentinel, so
// a literal `null` body is indistinguishable from "no data" (see PBT.md).
const payload: fc.Arbitrary<Payload> = fc.jsonValue().filter((v): v is Payload => v !== null);

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    json: async () => body,
  } as Response;
}

describe("useFetch: single request", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.prop([payload], params)(
    "any JSON payload comes back as data, unchanged, with a timestamp",
    async (body) => {
      vi.mocked(fetch).mockResolvedValue(jsonResponse(body));
      const { result, unmount } = renderHook(() => useFetch<unknown>("/x"));
      expect(result.current.loading).toBe(true);
      await act(async () => {});
      expect(result.current.data).toEqual(body);
      expect(result.current).toMatchObject({ loading: false, refreshing: false, error: null, stale: false });
      expect(result.current.lastUpdatedAt).not.toBeNull();
      unmount();
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([fc.integer({ min: 100, max: 599 }).filter((s) => s < 200 || s > 299)], params)(
    "a non-2xx status becomes a FetchError carrying that status and the url, with no data",
    async (status) => {
      vi.mocked(fetch).mockResolvedValue(jsonResponse({ nope: true }, status));
      const { result, unmount } = renderHook(() => useFetch<unknown>("/orders/1"));
      await act(async () => {});
      const error = result.current.error;
      expect(error).toBeInstanceOf(FetchError);
      expect((error as FetchError).status).toBe(status);
      expect((error as FetchError).url).toBe("/orders/1");
      expect(result.current).toMatchObject({ data: null, loading: false, stale: false });
      unmount();
    },
    PROP_TIMEOUT_MS,
  );

  it.prop(
    [fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null), fc.constant(undefined))],
    params,
  )(
    "a rejection that is not an Error is wrapped in a FetchError (status null), never thrown",
    async (thrown) => {
      vi.mocked(fetch).mockRejectedValue(thrown);
      const { result, unmount } = renderHook(() => useFetch<unknown>("/x"));
      await act(async () => {});
      const error = result.current.error;
      expect(error).toBeInstanceOf(FetchError);
      expect((error as FetchError).status).toBeNull();
      expect(error!.message).toBe(String(thrown));
      expect(result.current.loading).toBe(false);
      unmount();
    },
    PROP_TIMEOUT_MS,
  );
});

/* ---- model-based: interleaved refetch / settle / url change ---------------
 * The contract under test (see useFetch.ts): only the LATEST request issued
 * for the CURRENT url may change state; a slow older response must never
 * clobber a newer one; a failed refresh keeps the last good data and marks it
 * stale; the first load is `loading`, later ones `refreshing`. */

type Outcome =
  | { kind: "ok"; body: Payload }
  | { kind: "http"; status: number }
  | { kind: "net"; thrown: string };

interface Model {
  url: string;
  issued: number; // ids handed out so far (the hook's requestId)
  latest: number; // id whose outcome is allowed to land
  data: Payload | null;
  error: Outcome | null;
  loading: boolean;
  refreshing: boolean;
  hasUpdatedAt: boolean;
  pending: number[]; // ids still unresolved, oldest first
}

interface Real {
  result: { current: FetchState<unknown> };
  rerender: (props: { url: string }) => void;
  unmount: () => void;
  settlers: Map<number, (o: Outcome) => void>;
}

type Cmd = fc.AsyncCommand<Model, Real, true>;

function check(m: Model, real: Real): void {
  const s = real.result.current;
  expect(s.data).toEqual(m.data);
  expect(s.loading).toBe(m.loading);
  expect(s.refreshing).toBe(m.refreshing);
  expect(s.error !== null).toBe(m.error !== null);
  expect(s.stale).toBe(m.data !== null && m.error !== null);
  expect(s.lastUpdatedAt !== null).toBe(m.hasUpdatedAt);
  // structural invariants, independent of the model
  expect(s.loading && s.data !== null).toBe(false);
  expect(s.refreshing && s.data === null).toBe(false);
  expect(s.loading && s.refreshing).toBe(false);
  if (m.error?.kind === "http") {
    expect(s.error).toBeInstanceOf(FetchError);
    expect((s.error as FetchError).status).toBe(m.error.status);
  }
  if (m.error?.kind === "net") {
    expect(s.error).toBeInstanceOf(FetchError);
    expect((s.error as FetchError).status).toBeNull();
  }
}

class RefetchCmd implements Cmd {
  check = async (): Promise<boolean> => true;
  async run(m: Model, real: Real): Promise<void> {
    await act(async () => {
      real.result.current.refetch();
    });
    m.latest = ++m.issued;
    m.pending.push(m.latest);
    m.loading = m.data === null;
    m.refreshing = m.data !== null;
    m.error = null;
    check(m, real);
  }
  toString = (): string => "refetch";
}

class SettleCmd implements Cmd {
  readonly pick: number;
  readonly outcome: Outcome;
  constructor(pick: number, outcome: Outcome) {
    this.pick = pick;
    this.outcome = outcome;
  }
  check = async (m: Readonly<Model>): Promise<boolean> => m.pending.length > 0;
  async run(m: Model, real: Real): Promise<void> {
    const id = m.pending.splice(this.pick % m.pending.length, 1)[0]!;
    const o = this.outcome;
    await act(async () => {
      real.settlers.get(id)!(o);
    });
    if (id === m.latest) {
      m.loading = false;
      m.refreshing = false;
      if (o.kind === "ok") {
        m.data = o.body;
        m.error = null;
        m.hasUpdatedAt = true;
      } else {
        m.error = o;
      }
    }
    check(m, real);
  }
  toString = (): string =>
    `settle(pending #${this.pick}, ${this.outcome.kind}${this.outcome.kind === "http" ? " " + this.outcome.status : ""})`;
}

class ChangeUrlCmd implements Cmd {
  readonly url: string;
  constructor(url: string) {
    this.url = url;
  }
  // Re-rendering with the same url is not a change of target: nothing resets.
  check = async (m: Readonly<Model>): Promise<boolean> => m.url !== this.url;
  async run(m: Model, real: Real): Promise<void> {
    await act(async () => {
      real.rerender({ url: this.url });
    });
    m.latest = ++m.issued;
    m.pending.push(m.latest);
    Object.assign(m, { url: this.url, data: null, error: null, loading: true, refreshing: false, hasUpdatedAt: false });
    check(m, real);
  }
  toString = (): string => `changeUrl(${this.url})`;
}

const outcome: fc.Arbitrary<Outcome> = fc.oneof(
  { weight: 3, arbitrary: payload.map((body): Outcome => ({ kind: "ok", body })) },
  { weight: 1, arbitrary: fc.constantFrom(404, 500, 503).map((status): Outcome => ({ kind: "http", status })) },
  { weight: 1, arbitrary: fc.constant<Outcome>({ kind: "net", thrown: "network down" }) },
);

const commands = fc.commands(
  [
    fc.constant(new RefetchCmd()),
    fc.tuple(fc.nat(5), outcome).map(([pick, o]) => new SettleCmd(pick, o)),
    fc.constantFrom("/a", "/b", "/c").map((u) => new ChangeUrlCmd(u)),
  ],
  { maxCommands: 25 },
);

describe("useFetch: model-based (interleaved refetch / out-of-order settle / url change)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.prop([commands], params)(
    "state always equals the model: only the latest request for the current url can land",
    async (cmds) => {
      const settlers = new Map<number, (o: Outcome) => void>();
      let issuedByFetch = 0;
      vi.mocked(fetch).mockImplementation(
        () =>
          new Promise<Response>((resolve, reject) => {
            settlers.set(++issuedByFetch, (o) => {
              if (o.kind === "ok") resolve(jsonResponse(o.body));
              else if (o.kind === "http") resolve(jsonResponse({}, o.status));
              else reject(o.thrown);
            });
          }),
      );

      const hook = renderHook(({ url }) => useFetch<unknown>(url), {
        initialProps: { url: "/a" },
      });
      const model: Model = {
        url: "/a",
        issued: 1,
        latest: 1,
        data: null,
        error: null,
        loading: true,
        refreshing: false,
        hasUpdatedAt: false,
        pending: [1],
      };
      const real: Real = {
        result: hook.result,
        rerender: hook.rerender,
        unmount: hook.unmount,
        settlers,
      };
      try {
        check(model, real);
        await fc.asyncModelRun(() => ({ model, real }), cmds);
        expect(issuedByFetch).toBe(model.issued);
      } finally {
        hook.unmount();
      }
    },
    PROP_TIMEOUT_MS,
  );
});
