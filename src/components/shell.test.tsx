import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { AppShell, Breadcrumbs } from "./AppShell";
import { Card } from "./Card";
import { KpiStat } from "./KpiStat";
import { LaunchTile } from "./LaunchTile";
import { NavigationProvider } from "../navigation/NavigationContext";
import type { LinkComponent, LinkProps } from "../navigation/NavigationContext";

// The navigation chrome has no branching worth a property, but it carries the contract every consumer relies on:
// where the landmarks are, who is "current", and that an injected router link is used everywhere a link is drawn.

const NAV = [
  { id: "orders", label: "Orders", href: "/orders", active: true },
  { id: "inventory", label: "Inventory", href: "/inventory" },
  { id: "tasks", label: "Tasks", href: "/tasks" },
];

describe("AppShell", () => {
  it("is one banner, one primary nav and one main landmark, in that order", () => {
    render(<AppShell nav={NAV}><p>body</p></AppShell>);
    const banner = screen.getByRole("banner");
    const nav = within(banner).getByRole("navigation", { name: "Primary" });
    const main = screen.getByRole("main");
    expect(banner.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(["Orders", "Inventory", "Tasks"]);
    expect(within(main).getByText("body")).toBeInTheDocument();
  });

  it("marks exactly the active item as the current page, and styles it", () => {
    render(<AppShell nav={NAV}>x</AppShell>);
    const links = within(screen.getByRole("navigation", { name: "Primary" })).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("aria-current"))).toEqual(["page", null, null]);
    expect(links.map((a) => a.classList.contains("wh-shell__nav-item--active"))).toEqual([true, false, false]);
    expect(links.every((a) => a.classList.contains("wh-shell__nav-item"))).toBe(true);
  });

  it("keeps every href as given", () => {
    render(<AppShell nav={NAV}>x</AppShell>);
    const hrefs = within(screen.getByRole("navigation", { name: "Primary" })).getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/orders", "/inventory", "/tasks"]);
  });

  it("the skip link targets the main landmark, which can take focus", () => {
    render(<AppShell nav={NAV}>x</AppShell>);
    const skip = screen.getByRole("link", { name: "Skip to content" });
    const target = screen.getByRole("main");
    expect(skip.getAttribute("href")).toBe(`#${target.id}`);
    expect(target.getAttribute("tabindex")).toBe("-1");
    target.focus();
    expect(document.activeElement).toBe(target);
  });

  it("brand defaults to the console wordmark, is replaceable, and its mark is hidden from assistive tech", () => {
    const { rerender, container } = render(<AppShell nav={NAV}>x</AppShell>);
    expect(screen.getByText("Warehouse Console")).toBeInTheDocument();
    rerender(<AppShell nav={NAV} brand="Orders (dev)">x</AppShell>);
    expect(screen.queryByText("Warehouse Console")).toBeNull();
    expect(screen.getByText("Orders (dev)")).toBeInTheDocument();
    expect(container.querySelector(".wh-shell__brand-mark")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("renders the site switcher slot only when one is given", () => {
    const { rerender, container } = render(<AppShell nav={NAV}>x</AppShell>);
    expect(container.querySelector(".wh-shell__site-switcher")).toBeNull();
    rerender(<AppShell nav={NAV} siteSwitcher={<select aria-label="Site"><option>S1</option></select>}>x</AppShell>);
    expect(within(container.querySelector(".wh-shell__site-switcher") as HTMLElement).getByRole("combobox", { name: "Site" })).toBeInTheDocument();
  });

  it("an empty nav still renders a labelled, empty navigation", () => {
    render(<AppShell nav={[]}>x</AppShell>);
    expect(within(screen.getByRole("navigation", { name: "Primary" })).queryAllByRole("link")).toEqual([]);
  });
});

describe("Breadcrumbs", () => {
  const ITEMS = [{ label: "Home", href: "/" }, { label: "Orders", href: "/orders" }, { label: "A-1" }];

  it("links every crumb that has an href and marks the one without as the current page", () => {
    render(<Breadcrumbs items={ITEMS} />);
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(nav).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["Home", "/"], ["Orders", "/orders"]]);
    const current = within(nav).getByText("A-1");
    expect(current.getAttribute("aria-current")).toBe("page");
    expect(current.closest("a")).toBeNull();
  });

  it("puts a hidden separator between crumbs, never before the first", () => {
    const { container } = render(<Breadcrumbs items={ITEMS} />);
    const seps = container.querySelectorAll(".wh-breadcrumbs__sep");
    expect(seps).toHaveLength(2);
    expect(Array.from(seps).every((s) => s.getAttribute("aria-hidden") === "true")).toBe(true);
    expect(container.querySelector(".wh-breadcrumbs__item:first-child .wh-breadcrumbs__sep")).toBeNull();
  });

  it("renders duplicate labels without a key clash", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(<Breadcrumbs items={[{ label: "Same", href: "/a" }, { label: "Same", href: "/b" }]} />);
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
  });

  it("an empty trail is an empty labelled navigation", () => {
    const { container } = render(<Breadcrumbs items={[]} />);
    expect(container.querySelectorAll(".wh-breadcrumbs__item")).toHaveLength(0);
  });
});

describe("LaunchTile", () => {
  it("is one link carrying context, title and description, and the badge only when given", () => {
    const { rerender } = render(<LaunchTile context="order-management" title="Orders" description="All orders" href="/orders" />);
    const tile = screen.getByRole("link");
    expect(tile.getAttribute("href")).toBe("/orders");
    expect(tile.textContent).toBe("order-managementOrdersAll orders");
    expect(tile.querySelector(".wh-launch-tile__badge")).toBeNull();
    rerender(<LaunchTile context="order-management" title="Orders" description="All orders" href="/orders" badge="12 late" />);
    expect(screen.getByRole("link").querySelector(".wh-launch-tile__badge")?.textContent).toBe("12 late");
  });

  it("an empty badge string draws no badge", () => {
    render(<LaunchTile context="c" title="t" description="d" href="/x" badge="" />);
    expect(screen.getByRole("link").querySelector(".wh-launch-tile__badge")).toBeNull();
  });
});

describe("Card", () => {
  it("gives a string title a heading and leaves a node title as it is", () => {
    const { rerender } = render(<Card title="Orders">body</Card>);
    expect(screen.getByRole("heading", { level: 2, name: "Orders" })).toBeInTheDocument();
    rerender(<Card title={<h3>Custom</h3>}>body</Card>);
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
    expect(screen.getByRole("heading", { level: 3, name: "Custom" })).toBeInTheDocument();
  });

  it("draws the header only when there is a title or actions", () => {
    const { container, rerender } = render(<Card>body</Card>);
    expect(container.querySelector("header")).toBeNull();
    rerender(<Card actions={<button type="button">Go</button>}>body</Card>);
    expect(within(container.querySelector("header") as HTMLElement).getByRole("button", { name: "Go" })).toBeInTheDocument();
    rerender(<Card title="T">body</Card>);
    expect(container.querySelector("header")).not.toBeNull();
  });

  it("pads the body unless told not to", () => {
    const { container, rerender } = render(<Card>body</Card>);
    const pad = (): string => (container.querySelector("section > div") as HTMLElement).style.padding;
    expect(pad()).toBe("var(--wh-space-5)");
    rerender(<Card padded={false}>body</Card>);
    expect(pad()).toBe("0px");
  });
});

describe("NavigationProvider: the injected link is used wherever the kit draws a link", () => {
  const seen: string[] = [];
  const RouterLink: LinkComponent = ({ href, children, ...rest }: LinkProps) => {
    seen.push(href);
    return <a data-router="yes" href={href} {...rest}>{children}</a>;
  };
  const inProvider = (ui: ReactElement): ReactElement => <NavigationProvider link={RouterLink}>{ui}</NavigationProvider>;

  it("AppShell nav, Breadcrumbs, LaunchTile and a linked KpiStat all go through it, with their className and aria-current", () => {
    seen.length = 0;
    const { container } = render(
      inProvider(
        <AppShell nav={NAV}>
          <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Here" }]} />
          <LaunchTile context="c" title="t" description="d" href="/tile" />
          <KpiStat label="K" value={1} href="/kpi" />
        </AppShell>,
      ),
    );
    expect(seen.sort()).toEqual(["/", "/inventory", "/kpi", "/orders", "/tasks", "/tile"].sort());
    const routed = Array.from(container.querySelectorAll("a[data-router]"));
    expect(routed).toHaveLength(6);
    expect(container.querySelector('a[data-router][aria-current="page"]')?.textContent).toBe("Orders");
    expect(container.querySelector("a[data-router].wh-launch-tile")).not.toBeNull();
  });

  it("without a provider every link is a plain anchor", () => {
    const { container } = render(<AppShell nav={NAV}><LaunchTile context="c" title="t" description="d" href="/tile" /></AppShell>);
    expect(container.querySelectorAll("a[data-router]")).toHaveLength(0);
    expect(container.querySelector("a.wh-launch-tile")?.getAttribute("href")).toBe("/tile");
  });

  it("a per-instance renderLink beats the provider", () => {
    const Local: LinkComponent = ({ href, children, ...rest }: LinkProps) => <a data-local="yes" href={href} {...rest}>{children}</a>;
    const { container } = render(inProvider(<AppShell nav={NAV} renderLink={Local}>x</AppShell>));
    expect(container.querySelectorAll("nav a[data-local]")).toHaveLength(3);
    expect(container.querySelectorAll("nav a[data-router]")).toHaveLength(0);
  });

  it("clicking a routed link reaches the host's handler (the point of injecting it)", () => {
    const onNavigate = vi.fn();
    const Spa: LinkComponent = ({ href, children, ...rest }: LinkProps) => (
      <a href={href} {...rest} onClick={(e) => { e.preventDefault(); onNavigate(href); }}>{children}</a>
    );
    render(<NavigationProvider link={Spa}><AppShell nav={NAV}>x</AppShell></NavigationProvider>);
    fireEvent.click(screen.getByRole("link", { name: "Inventory" }));
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith("/inventory");
  });
});
