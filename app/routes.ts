import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

export default [
  index("routes/landingPage.tsx"),
  // Visualizers need a running audio source.
  layout("routes/requireAudioLayout.tsx", [
    route("/cubes", "routes/cubesPage.tsx"),
    route("/trio-color-wave", "routes/trioColorWavePage.tsx"),
    route("/dancing-character", "routes/dancingCharacterPage.tsx"),
    route("/bass-ink", "routes/bassInkPage.tsx"),
    route("/spinning-vortex", "routes/spinningVortexPage.tsx"),
    route("/pin-wall", "routes/pinWallPage.tsx"),
    // DEV only: the visualizer concept lab; production redirects it to /.
    route("/lab", "routes/labPage.tsx"),
  ]),
] satisfies RouteConfig;
