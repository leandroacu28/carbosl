import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { displayUnit, isTemperatureUnit } from "@/lib/units";
import { Measure } from "./measure";

function renderMeasure(value: string | number, unit?: string | null) {
  const { container } = render(<Measure value={value} unit={unit} />);
  return container.firstElementChild as HTMLElement;
}

describe("Measure", () => {
  it("splits the number and a smaller unit, reading as one text", () => {
    const measure = renderMeasure(1870, "ºC");
    // The data's ordinal "º" is shown, and read, as a degree sign.
    expect(measure).toHaveTextContent(/^1870\s°C$/);
    const number = screen.getByText("1870");
    expect(number).toHaveClass("font-mono", "tabular-nums");
    const unit = screen.getByText("°C");
    expect(unit).toHaveClass("text-muted-foreground");
    expect(unit).not.toBe(number);
  });

  it("keeps the printed text of the value", () => {
    expect(renderMeasure("> 99", "%")).toHaveTextContent(/^> 99\s%$/);
  });

  it.each([
    ["no unit", "2.9", null],
    ["an empty unit", "2.9", ""],
    ["a value that does not apply", "--", "ºC"],
  ])("shows no unit for %s", (_case, value, unit) => {
    const measure = renderMeasure(value, unit);
    expect(measure).toHaveTextContent(new RegExp(`^${value}$`));
    expect(measure.children).toHaveLength(1);
  });
});

describe("units", () => {
  it.each([
    ["ºC", true],
    ["°C", true],
    [" º C ", true],
    ["°c", true],
    ["cal/g/ºC", false],
    ["1/ºC x 10-6", false],
    ["mm", false],
    [null, false],
    [undefined, false],
  ])("tells whether %o is a temperature: %s", (unit, expected) => {
    expect(isTemperatureUnit(unit)).toBe(expected);
  });

  it("writes degrees with the degree sign", () => {
    expect(displayUnit("ºC")).toBe("°C");
    expect(displayUnit("cal/g/ºC")).toBe("cal/g/°C");
    expect(displayUnit("g/cm³")).toBe("g/cm³");
  });
});
