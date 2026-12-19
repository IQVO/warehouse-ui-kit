import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../src/index";
import "./gallery.css";
import { CASES } from "./cases";

// Every component in every state, once per surface (the standard workspace and `data-surface="monitor"`).
// Each case is addressed by `data-case="<surface>/<id>"`; visual/gallery.spec.ts screenshots one box per case.
const SURFACES = ["standard", "monitor"] as const;

export function Gallery() {
  return (
    <div className="gallery">
      {SURFACES.map((surface) => (
        <section key={surface} data-surface={surface === "monitor" ? "monitor" : undefined} data-gallery-surface={surface}>
          <h1 className="gallery__surface-title">{surface}</h1>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {CASES.map((c) => (
              <div key={c.id} className="gallery__case" data-case={`${surface}/${c.id}`} style={{ width: c.width ?? 640 }}>
                {c.render()}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Gallery />
  </StrictMode>,
);
