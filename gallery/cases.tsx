import type { ReactElement } from "react";
import { CHROME_CASES } from "./cases.chrome";
import { DATA_CASES } from "./cases.data";

export interface GalleryCase {
  /** Stable id: it names the baseline PNG (`<surface>-<id>`), so renaming a case replaces its baseline. */
  id: string;
  render: () => ReactElement;
  /** Width of the case box in px (default 640). Fixed, so a baseline never depends on the viewport. */
  width?: number;
}

/** Adding a component to the kit means adding its cases here (see .claude/skills/add-ui-kit-component). */
export const CASES: GalleryCase[] = [...CHROME_CASES, ...DATA_CASES];
