import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { FacetGroup, orderItems, type FacetItem } from "./selector-facet-group";

const few: FacetItem[] = [
  { id: 1, label: "Sin uso", count: 0 },
  { id: 2, label: "Poco", count: 1 },
  { id: 3, label: "Mucho", count: 9 },
  { id: 4, label: "Medio", count: 4 },
  { id: 5, label: "Medio bis", count: 4 },
  { id: 6, label: "Otro", count: 2 },
  { id: 7, label: "Último", count: 3 },
];

const cities = [
  "Bahía Blanca",
  "Córdoba",
  "Rosario",
  "Mendoza",
  "Neuquén",
  "Salta",
  "Tucumán",
  "Paraná",
  "Posadas",
  "Río Gallegos",
  "Ushuaia",
];
const many: FacetItem[] = cities.map((label, index) => ({
  id: 100 + index,
  label,
  count: index + 1,
}));

const nameOf = new Map(
  [...few, ...many].map((item) => [String(item.id), item.label]),
);

function Harness({
  items,
  initial = [],
  onChange = () => {},
}: {
  items: FacetItem[];
  initial?: number[];
  onChange?: (ids: number[]) => void;
}) {
  const [selected, setSelected] = useState(initial);
  return (
    <FacetGroup
      legend="Ciudad"
      items={items}
      selected={selected}
      onChange={(ids) => {
        setSelected(ids);
        onChange(ids);
      }}
    />
  );
}

/** The choices on screen, in order, by label. */
const labels = () =>
  screen
    .queryAllByRole<HTMLInputElement>("checkbox")
    .map((box) => nameOf.get(box.value));

// The label sits in a span next to the chevron icon.
const summary = () =>
  screen
    .getByText(/^Ciudad/, { selector: "summary > span" })
    .closest("summary")!;

async function open(user: ReturnType<typeof userEvent.setup>) {
  await user.click(summary());
}

describe("orderItems", () => {
  it("puts the chosen first, then by products, the empty ones last", () => {
    expect(orderItems(few, [2]).map((item) => item.id)).toEqual([
      2, 3, 4, 5, 7, 6, 1,
    ]);
  });

  it("keeps a chosen choice without products first", () => {
    expect(orderItems(few, [1, 6]).map((item) => item.id)).toEqual([
      6, 1, 3, 4, 5, 7, 2,
    ]);
  });
});

describe("FacetGroup", () => {
  it("starts folded without a choice", () => {
    render(<Harness items={few} />);
    expect(summary().closest("details")).not.toHaveAttribute("open");
  });

  it("shows five choices and the rest on demand", async () => {
    const user = userEvent.setup();
    render(<Harness items={few} />);
    await open(user);
    expect(labels()).toEqual(["Mucho", "Medio", "Medio bis", "Último", "Otro"]);
    const more = screen.getByRole("button", { name: "Ver más (2)" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    await user.click(more);
    expect(labels()).toEqual([
      "Mucho",
      "Medio",
      "Medio bis",
      "Último",
      "Otro",
      "Poco",
      "Sin uso",
    ]);
    // The empty choice stays shown but cannot be taken.
    expect(screen.getByRole("checkbox", { name: /Sin uso/ })).toBeDisabled();
    const less = screen.getByRole("button", { name: "Ver menos" });
    expect(less).toHaveAttribute("aria-expanded", "true");
    await user.click(less);
    expect(labels()).toHaveLength(5);
  });

  it("opens with a choice beyond the first five on top", () => {
    render(<Harness items={few} initial={[2]} />);
    expect(summary().closest("details")).toHaveAttribute("open");
    expect(summary()).toHaveTextContent("Ciudad (1), 1 elegida");
    expect(labels()[0]).toBe("Poco");
    expect(screen.getByRole("checkbox", { name: /Poco/ })).toBeChecked();
  });

  it("shows every choice made when there are more than five", () => {
    const chosen = many.slice(0, 7).map((item) => item.id);
    render(<Harness items={many} initial={chosen} />);
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(7);
    expect(boxes.every((box) => (box as HTMLInputElement).checked)).toBe(true);
    expect(screen.getByRole("button", { name: "Ver más (4)" })).toBeVisible();
  });

  it("ignores choices of other groups but keeps them", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness items={few} initial={[999]} onChange={onChange} />);
    // Nothing of this group is chosen: folded, without a count.
    expect(summary()).toHaveTextContent(/^Ciudad$/);
    expect(summary().closest("details")).not.toHaveAttribute("open");
    await open(user);
    await user.click(screen.getByRole("checkbox", { name: /Mucho/ }));
    expect(onChange).toHaveBeenLastCalledWith([999, 3]);
    expect(summary()).toHaveTextContent("Ciudad (1)");
  });

  it("leaves a choice in its place, with the focus, until reopened", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness items={few} />);
    await open(user);
    const before = labels();
    const otro = screen.getByRole("checkbox", { name: /Otro/ });
    otro.focus();
    await user.keyboard(" ");
    expect(otro).toBeChecked();
    expect(otro).toHaveFocus();
    expect(labels()).toEqual(before);
    // New counts after the search do not move anything either.
    rerender(
      <Harness
        items={few.map((item) => ({ ...item, count: 20 - item.count }))}
      />,
    );
    expect(labels()).toEqual(before);
    expect(otro).toHaveFocus();
    // Folding and opening again puts the chosen first.
    await open(user);
    await open(user);
    expect(labels()[0]).toBe("Otro");
  });

  it("adds new choices last and drops the ones that left", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness items={few.slice(0, 5)} />);
    await open(user);
    expect(labels()).toEqual(["Mucho", "Medio", "Medio bis", "Poco", "Sin uso"]);
    rerender(
      <Harness
        items={[...few.slice(1, 5), { id: 8, label: "Nuevo", count: 50 }]}
      />,
    );
    nameOf.set("8", "Nuevo");
    expect(labels()).toEqual(["Mucho", "Medio", "Medio bis", "Poco", "Nuevo"]);
  });

  it("has no extra controls for a short group", async () => {
    const user = userEvent.setup();
    render(<Harness items={few.slice(0, 5)} />);
    await open(user);
    expect(screen.queryByRole("button", { name: /Ver más/ })).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("offers a search only above ten choices", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Harness items={many.slice(0, 10)} />);
    await open(user);
    expect(screen.queryByRole("searchbox")).toBeNull();
    unmount();
    render(<Harness items={many} />);
    await open(user);
    expect(
      screen.getByRole("searchbox", { name: "Buscar en Ciudad" }),
    ).toBeInTheDocument();
  });

  it("searches without case or accents and shows every match", async () => {
    const user = userEvent.setup();
    render(<Harness items={many} />);
    await open(user);
    const search = screen.getByRole("searchbox", { name: "Buscar en Ciudad" });
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();
    await user.type(search, "  CORDOBA ");
    expect(labels()).toEqual(["Córdoba"]);
    expect(status).toHaveTextContent("1 resultado");
    await user.clear(search);
    await user.type(search, "a");
    // Every match, past the five of the folded view.
    expect(labels().length).toBeGreaterThan(5);
    expect(status).toHaveTextContent(`${labels().length} resultados`);
    expect(screen.queryByRole("button", { name: /Ver más/ })).toBeNull();
    await user.clear(search);
    expect(labels()).toHaveLength(5);
    expect(status).toBeEmptyDOMElement();
    expect(screen.getByRole("button", { name: "Ver más (6)" })).toBeVisible();
  });

  it("says when nothing matches", async () => {
    const user = userEvent.setup();
    render(<Harness items={many} />);
    await open(user);
    await user.type(
      screen.getByRole("searchbox", { name: "Buscar en Ciudad" }),
      "xyz",
    );
    expect(screen.getByRole("status")).toHaveTextContent("Sin resultados.");
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("keeps the choices that the search hides, and says so", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness items={many} onChange={onChange} />);
    await open(user);
    const search = screen.getByRole("searchbox", { name: "Buscar en Ciudad" });
    await user.type(search, "salta");
    await user.click(screen.getByRole("checkbox", { name: /Salta/ }));
    await user.clear(search);
    await user.type(search, "neuquen");
    expect(
      screen.getByText("1 elegida oculta por la búsqueda"),
    ).toBeVisible();
    await user.click(screen.getByRole("checkbox", { name: /Neuquén/ }));
    expect(onChange).toHaveBeenLastCalledWith([105, 104]);
    await user.clear(search);
    await user.type(search, "cordoba");
    expect(
      screen.getByText("2 elegidas ocultas por la búsqueda"),
    ).toBeVisible();
    await user.clear(search);
    // Both chosen lead the folded view, past their place by products.
    expect(labels().slice(0, 2)).toEqual(["Salta", "Neuquén"]);
    expect(screen.getByRole("checkbox", { name: /Salta/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Neuquén/ })).toBeChecked();
  });
});
