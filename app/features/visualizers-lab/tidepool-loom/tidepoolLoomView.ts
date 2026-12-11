export interface Scale2 {
    x: number;
    y: number;
}

// The simulation is a unit square, so the display shows a centered window of it that covers the canvas: the longer
// canvas side shows the whole pool and the shorter side a band of it. Writes the uv scale of that window into `out`.
export function coverScale(width: number, height: number, out: Scale2): Scale2 {
    const aspect = width > 0 && height > 0 ? width / height : 1;
    out.x = aspect >= 1 ? 1 : aspect;
    out.y = aspect >= 1 ? 1 / aspect : 1;
    return out;
}
