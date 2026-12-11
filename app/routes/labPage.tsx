import { lazy, Suspense } from "react";
import { redirect } from "react-router";

// DEV only: the visualizer concept lab (docs/plans/visualizer-lab). The lab is loaded through an
// `import.meta.env.DEV`-guarded lazy import, as root.tsx loads the dev scope, so the production build has none of it;
// there this route only sends the visitor home.
const LabPage = import.meta.env.DEV
  ? lazy(() => import("~/features/visualizers-lab/LabPage").then((m) => ({ default: m.LabPage })))
  : null;

export function clientLoader() {
  if (!import.meta.env.DEV) {
    return redirect("/");
  }
  return null;
}

export function meta() {
  return [{ title: "Audio Visualizer - Lab" }];
}

export default function Lab() {
  if (!LabPage) return null;
  return (
    <Suspense fallback={null}>
      <LabPage />
    </Suspense>
  );
}
