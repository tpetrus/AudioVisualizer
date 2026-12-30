// The dusk sky and the moon. Both write sRGB values directly.

export const ALLEY_CHOIR_BACKDROP_VERTEX = /* glsl */ `
    varying vec2 vPoint;

    void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vPoint = world.xy;
        gl_Position = projectionMatrix * viewMatrix * world;
    }
`;

export const ALLEY_CHOIR_SKY_FRAGMENT = /* glsl */ `
    varying vec2 vPoint;

    void main() {
        float y = vPoint.y;
        vec3 color = mix(vec3(0.93, 0.56, 0.44), vec3(0.67, 0.33, 0.52), smoothstep(-0.2, 1.8, y));
        color = mix(color, vec3(0.30, 0.20, 0.45), smoothstep(1.2, 4.6, y));
        color = mix(color, vec3(0.08, 0.10, 0.25), smoothstep(3.8, 9.0, y));
        // A grain of dither keeps the long gradient from banding.
        float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        gl_FragColor = vec4(color + (grain - 0.5) / 255.0, 1.0);
    }
`;

export const ALLEY_CHOIR_MOON_FRAGMENT = /* glsl */ `
    uniform vec2 uCenter;
    uniform float uRadius;
    uniform float uHalo;

    varying vec2 vPoint;

    // A soft-edged crater at the given center and size, in moon radii.
    float crater(vec2 p, vec2 center, float size) {
        float d = length(p - center) - size;
        float edge = max(fwidth(d), 0.001);
        return 1.0 - smoothstep(-edge, edge, d);
    }

    void main() {
        vec2 p = (vPoint - uCenter) / uRadius;
        float r = length(p);
        float edge = max(fwidth(r), 0.001);
        float disc = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, r);

        vec3 moon = mix(vec3(1.0, 0.87, 0.68), vec3(1.0, 0.95, 0.82), smoothstep(-0.9, 0.7, p.y - 0.3 * p.x));
        float marks = crater(p, vec2(-0.55, 0.42), 0.17);
        marks = max(marks, crater(p, vec2(-0.34, 0.60), 0.075));
        marks = max(marks, crater(p, vec2(0.52, 0.56), 0.11));
        marks = max(marks, crater(p, vec2(0.70, 0.12), 0.20));
        marks = max(marks, crater(p, vec2(0.08, 0.80), 0.055));
        marks = max(marks, crater(p, vec2(-0.74, -0.06), 0.085));
        marks = max(marks, crater(p, vec2(0.30, 0.30), 0.045));
        marks = max(marks, crater(p, vec2(-0.12, 0.22), 0.13) * 0.6);
        moon = mix(moon, vec3(0.95, 0.78, 0.58), 0.42 * marks);

        float outside = max(r - 1.0, 0.0);
        float halo = (0.34 + 0.16 * uHalo) * exp(-outside * 6.0) + (0.14 + 0.08 * uHalo) * exp(-outside * 1.8);
        // The quad ends at two radii, so the halo has to be gone by then.
        halo *= 1.0 - smoothstep(1.5, 2.0, r);
        float alpha = disc + (1.0 - disc) * halo;
        vec3 color = mix(vec3(1.0, 0.78, 0.62), moon, disc / max(alpha, 0.001));
        gl_FragColor = vec4(color, alpha);
    }
`;
