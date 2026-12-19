import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { useFetch, FetchError } from "./useFetch";

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    json: async () => body,
  } as Response;
}

describe("useFetch", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("loads once and reports the payload", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ depth: 12 }));

    const { result } = renderHook(() => useFetch<{ depth: number }>("/queues"));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toEqual({ depth: 12 });
    expect(result.current.stale).toBe(false);
    expect(result.current.lastUpdatedAt).toBeTypeOf("number");
  });

  /**
   * The defect this guards: the previous implementation set `data: null`
   * in its catch block, so a single failed poll blanked the entire
   * dashboard. On a wall display that turns one dropped packet into an
   * empty screen.
   */
  it("keeps the last good data when a refresh fails, and marks it stale", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse({ depth: 12 }))
      .mockResolvedValueOnce(jsonResponse(null, 503));

    const { result } = renderHook(() => useFetch<{ depth: number }>("/queues"));
    await waitFor(() => expect(result.current.data).toEqual({ depth: 12 }));

    await act(async () => {
      result.current.refetch();
    });

    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.data).toEqual({ depth: 12 }); // NOT blanked
    expect(result.current.stale).toBe(true);
    expect(result.current.loading).toBe(false);
  });

  it("does not re-enter the loading state on a background refresh", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ depth: 1 }));

    const { result } = renderHook(() => useFetch<{ depth: number }>("/queues"));
    await waitFor(() => expect(result.current.data).not.toBeNull());

    act(() => {
      result.current.refetch();
    });

    // Skeletons must not flash over data that is already on screen.
    expect(result.current.loading).toBe(false);
    await waitFor(() => expect(result.current.refreshing).toBe(false));
  });

  it("surfaces the HTTP status so callers can tell 404 from 503", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(null, 404));

    const { result } = renderHook(() => useFetch("/orders/nope/lifecycle"));

    await waitFor(() => expect(result.current.error).not.toBeNull());
    const err = result.current.error as FetchError;
    expect(err).toBeInstanceOf(FetchError);
    expect(err.status).toBe(404);
    // The operator-facing screen must be able to avoid printing the URL.
    expect(err.message).not.toContain("http");
  });

  /**
   * wes-work-planning's /paths/{id}/telemetry and /rebalance publish Kafka
   * events when read, and planning-mfe already fetches them through this
   * hook. A default poll interval would make every consumer an event
   * producer, so polling must stay strictly opt-in.
   */
  it("never polls unless pollMs is explicitly supplied", async () => {
    vi.useFakeTimers();
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ ok: true }));

    renderHook(() => useFetch("/paths/pick-zone-a/telemetry"));
    await vi.advanceTimersByTimeAsync(120_000);

    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("polls on the requested interval when asked to", async () => {
    vi.useFakeTimers();
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ ok: true }));

    renderHook(() => useFetch("/daily-brief", { pollMs: 1000 }));
    await vi.advanceTimersByTimeAsync(3_100);

    expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThanOrEqual(3);
    vi.useRealTimers();
  });

  it("does not fetch at all when url is null or disabled", () => {
    const { result } = renderHook(() => useFetch(null));
    expect(fetch).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);

    renderHook(() => useFetch("/orders/1", { enabled: false }));
    expect(fetch).not.toHaveBeenCalled();
  });
  /**
   * Regression (model-based test in useFetch.prop.test.tsx, shrunk
   * counterexample `[changeUrl(null), settle(pending #0, ...)]`): the answer
   * for the previous url landed after the url became null, showing that
   * url's data or error under an empty target.
   */
  it.each([
    ["data", () => jsonResponse({ order: "A-1" })],
    ["an error", () => jsonResponse(null, 503)],
  ] as const)("never shows the previous url's %s once the url becomes null", async (_label, answer) => {
    let settle!: (r: Response) => void;
    vi.mocked(fetch).mockImplementation(
      () => new Promise<Response>((resolve) => (settle = resolve)),
    );
    const { result, rerender } = renderHook(({ url }: { url: string | null }) => useFetch<unknown>(url), {
      initialProps: { url: "/orders/A-1" as string | null },
    });
    expect(result.current.loading).toBe(true);

    rerender({ url: null });
    await act(async () => {
      settle(answer());
    });

    expect(result.current).toMatchObject({ data: null, error: null, loading: false, stale: false });
    expect(result.current.lastUpdatedAt).toBeNull();
    expect(vi.mocked(fetch).mock.calls[0]![1]!.signal!.aborted).toBe(true);
  });
  it.each([
    ["a null url", null, {}],
    ["enabled: false", "/x", { enabled: false }],
  ] as const)("with %s it starts idle: no request, not loading, not refreshing", async (_l, url, opts) => {
    const { result } = renderHook(() => useFetch<unknown>(url, opts));
    await act(async () => {});
    expect(fetch).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ data: null, loading: false, refreshing: false, error: null, stale: false });
  });

  it("names its error FetchError, so callers can tell it from other errors", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(null, 404));
    const { result } = renderHook(() => useFetch<unknown>("/orders/9"));
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.error!.name).toBe("FetchError");
    expect(result.current.error!.message).toBe("Request failed with 404 Error");
  });
});
