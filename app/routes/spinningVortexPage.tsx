import { SpinningVortexPage } from "~/features/visualizers/spinning-vortex/SpinningVortexPage";
import type { Route } from "../+types/root";

export function meta(_args: Route.MetaArgs) {
  return [
    { title: "Audio Visualizer - Spinning Vortex" },
    { name: "description", content: "A flight down an endless crystal nave that follows the beat." },
  ];
}

export default function SpinningVortex() {
  return <SpinningVortexPage />;
}
