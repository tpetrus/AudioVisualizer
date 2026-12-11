// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// The page itself has its own spec; the route module only has to load it in DEV and send production home.
vi.mock("~/features/visualizers-lab/LabPage", () => ({ LabPage: () => <p>LabPage stand-in</p> }));

describe("labPage route", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("sets the document title", async () => {
    const { meta } = await import("./labPage");

    expect(meta()).toContainEqual({ title: "Audio Visualizer - Lab" });
  });

  it("lets the page load in DEV and renders it", async () => {
    const { clientLoader, default: Lab } = await import("./labPage");

    expect(clientLoader()).toBeNull();
    render(<Lab />);
    expect(await screen.findByText("LabPage stand-in")).toBeInTheDocument();
  });

  it("redirects home and renders nothing in production", async () => {
    vi.stubEnv("DEV", false);
    const { clientLoader, default: Lab } = await import("./labPage");

    const response = clientLoader();
    expect(response).toBeInstanceOf(Response);
    expect(response?.status).toBe(302);
    expect(response?.headers.get("Location")).toBe("/");
    const { container } = render(<Lab />);
    expect(container).toBeEmptyDOMElement();
  });
});
