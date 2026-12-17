// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Route } from "../+types/root";
import PinWall, { meta } from "./pinWallPage";

// The page itself has its own spec; the route module only has to mount it.
vi.mock("~/features/visualizers/pin-wall/PinWallPage", () => ({
  PinWallPage: () => <p>PinWallPage stand-in</p>,
}));

describe("pinWallPage route", () => {
  it("sets the document title", () => {
    const tags = meta({} as Route.MetaArgs);

    expect(tags).toContainEqual({ title: "Audio Visualizer - Pin Wall" });
    expect(tags).toContainEqual(expect.objectContaining({ name: "description" }));
  });

  it("renders the feature page", () => {
    render(<PinWall />);

    expect(screen.getByText("PinWallPage stand-in")).toBeInTheDocument();
  });
});
