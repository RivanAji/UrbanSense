import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RadiusControl } from "./RadiusControl";

describe("RadiusControl", () => {
  it("renders radius options", () => {
    render(<RadiusControl radiusKilometers={0.3} onRadiusChange={() => undefined} />);

    expect(screen.getByText("0.30")).toBeInTheDocument();
    expect(screen.getByText("1.20")).toBeInTheDocument();
  });

  it("calls onRadiusChange when the slider changes", () => {
    const onRadiusChange = vi.fn();
    render(<RadiusControl radiusKilometers={0.3} onRadiusChange={onRadiusChange} />);

    fireEvent.change(screen.getByLabelText("Radius: Distance from the center in kilometers"), {
      target: { value: "0.87" }
    });

    expect(onRadiusChange).toHaveBeenCalledWith(0.87);
  });
});
