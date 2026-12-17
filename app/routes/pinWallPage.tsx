import { PinWallPage } from "~/features/visualizers/pin-wall/PinWallPage";
import type { Route } from "../+types/root";

export function meta(_args: Route.MetaArgs) {
  return [
    { title: "Audio Visualizer - Pin Wall" },
    { name: "description", content: "A wall of pins that pushes out a relief of the music." },
  ];
}

export default function PinWall() {
  return <PinWallPage />;
}
