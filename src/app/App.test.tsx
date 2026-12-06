import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import App from "./App";

vi.mock("../components/map-view/MapView", () => ({
  MapView: ({ onCenterChange }: { onCenterChange: (center: { lng: number; lat: number }) => void }) => (
    <button type="button" onClick={() => onCenterChange({ lng: 106.8, lat: -6.2 })}>
      Interactive urban sensing map
    </button>
  )
}));

describe("App shell", () => {
  it("renders PRD-aligned shell with default radius and layers", () => {
    render(<App />);

    expect(screen.getByText("UrbanSense")).toBeInTheDocument();
    expect(screen.getAllByText("Radius").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("0.10 km")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Layers"));

    expect(screen.getByText("Boundary")).toBeInTheDocument();
    expect(screen.queryByText("Point Sample Data")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Opacity of Boundary")).toBeInTheDocument();
  });

  it("requires temporary imagery before segmentation", () => {
    render(<App />);

    fireEvent.click(screen.getByLabelText("Open Segmentation"));

    expect(screen.getByRole("button", { name: "Analysis" })).toBeInTheDocument();
    expect(screen.getByText("Segmentation")).toBeInTheDocument();
    expect(screen.getByText("Prepare a temporary street-view imagery layer first.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();
  });
});
