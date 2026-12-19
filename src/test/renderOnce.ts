import type { ReactElement } from "react";
import { cleanup, render } from "@testing-library/react";
import type { RenderResult } from "@testing-library/react";

/**
 * Render `ui`, run `check` against it, clean up, then yield one macrotask.
 * Use it for components whose markup contains a `<style>` element (DataTable).
 *
 * Why the yield: jsdom processes every inserted `<style>` through a task it
 * queues with `setImmediate`, and that task holds the whole detached subtree.
 * A fast-check property runs its cases back to back without ever returning to
 * the event loop, so the tasks (and every rendered tree, ~140 KB for a
 * 10-row DataTable) pile up until the property ends: the heap grows linearly
 * with FC_RUNS and 50000 runs aborted the nightly with a Node heap OOM.
 * `unmount`, `cleanup` and `container.remove()` do not help, the tree is
 * retained by the pending task, not by the DOM or by RTL. One `setImmediate`
 * per case lets jsdom drain its queue, and memory stays flat. The property,
 * its generator and its oracle are untouched.
 *
 * `cleanup()` runs in `finally` so a failing case (and every shrink step)
 * also leaves nothing behind.
 */
export async function renderOnce<T>(ui: ReactElement, check: (result: RenderResult) => T): Promise<T> {
  try {
    return check(render(ui));
  } finally {
    cleanup();
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}
