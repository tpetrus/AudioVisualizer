// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Route } from "../+types/root";
import SpinningVortex, { meta } from "./spinningVortexPage";

// The page itself has its own spec; the route module only has to mount it.
vi.mock("~/features/visualizers/spinning-vortex/SpinningVortexPage", () => ({
  SpinningVortexPage: () => <p>SpinningVortexPage stand-in</p>,
}));

describe("spinningVortexPage route", () => {
  it("sets the document title", () => {
    const tags = meta({} as Route.MetaArgs);

    expect(tags).toContainEqual({ title: "Audio Visualizer - Spinning Vortex" });
    expect(tags).toContainEqual(expect.objectContaining({ name: "description" }));
  });

  it("renders the feature page", () => {
    render(<SpinningVortex />);

    expect(screen.getByText("SpinningVortexPage stand-in")).toBeInTheDocument();
  });
});
