import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  describeRange,
  scalePercent,
  THERMAL_SCALE,
  ThermalScale,
} from "./thermal-scale";

const slot = (name: string) =>
  document.querySelector<HTMLElement>(`[data-slot='${name}']`);

describe("scalePercent", () => {
  it.each([
    [0, 0],
    [500, 25],
    [1870, 93.5],
    [2000, 100],
    // Outside the scale, values stick to its ends.
    [-40, 0],
    [2400, 100],
  ])("places %d °C at %d %%", (value, percent) => {
    expect(scalePercent(value)).toBe(percent);
  });
});

describe("describeRange", () => {
  it.each([
    [{ min: 1700, max: 1870 }, "1700 a 1870 °C"],
    [{ min: 1450, max: 1450 }, "1450 °C"],
    [{ min: 1600, max: null }, "desde 1600 °C"],
    [{ min: null, max: 1532.5 }, "hasta 1532,5 °C"],
  ])("describes %o as %s", (bounds, text) => {
    expect(describeRange(bounds)).toBe(text);
  });
});

describe("ThermalScale", () => {
  it("draws ten flat steps with the tick labels", () => {
    render(<ThermalScale value={1870} />);
    const scale = screen.getByRole("img", {
      name: "Escala térmica: 1870 °C de 2000 °C",
    });
    expect(THERMAL_SCALE.steps).toHaveLength(10);
    expect(scale).toHaveTextContent(/0\s*500\s*1000\s*1500\s*2000 °C/);
  });

  it("puts the needle and its label at the value", () => {
    render(<ThermalScale value={1500} label="1500 ºC" />);
    expect(slot("thermal-needle")).toHaveStyle({ left: "75%" });
    expect(screen.getByText("1500 ºC")).toHaveStyle({ left: "75%" });
  });

  it("clamps a value beyond the scale to its end, but says the value", () => {
    render(<ThermalScale value={2300} />);
    expect(slot("thermal-needle")).toHaveStyle({ left: "100%" });
    expect(
      screen.getByRole("img", { name: "Escala térmica: 2300 °C de 2000 °C" }),
    ).toBeInTheDocument();
  });

  it("brackets the available range without a selection", () => {
    render(<ThermalScale range={{ min: 1700, max: 1870 }} />);
    expect(
      screen.getByRole("img", { name: "Rango disponible: 1700 a 1870 °C" }),
    ).toBeInTheDocument();
    expect(slot("thermal-available")).toHaveStyle({ left: "85%" });
    expect(slot("thermal-selected")).toBeNull();
  });

  it("highlights the typed bounds, open ends reaching the scale's ends", () => {
    render(
      <ThermalScale
        range={{ min: 1700, max: 1870 }}
        selected={{ min: 1600, max: null }}
      />,
    );
    expect(
      screen.getByRole("img", {
        name: "Rango disponible: 1700 a 1870 °C; seleccionado: desde 1600 °C",
      }),
    ).toBeInTheDocument();
    expect(slot("thermal-selected")).toHaveStyle({
      left: "80%",
      width: "20%",
    });
  });

  it("ignores a selection without bounds", () => {
    render(
      <ThermalScale
        range={{ min: 1700, max: 1870 }}
        selected={{ min: null, max: null }}
      />,
    );
    expect(slot("thermal-selected")).toBeNull();
    expect(
      screen.getByRole("img", { name: "Rango disponible: 1700 a 1870 °C" }),
    ).toBeInTheDocument();
  });
});
