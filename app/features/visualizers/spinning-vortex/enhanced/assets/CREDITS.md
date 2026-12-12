# Spinning vortex enhanced textures

`stone-albedo.webp`, `stone-normal-rough.webp` and `ice-detail.webp` (512x512, seamlessly tileable) were generated
procedurally by `scripts/spinning-vortex-textures/generate.ts` in this repository. No third-party images or photographs
are used. The output is deterministic: running the script again reproduces the files byte for byte.

Regenerate them from the repository root with `npm run textures:vortex`, which runs:

```
npx esbuild scripts/spinning-vortex-textures/generate.ts --bundle --platform=node --format=esm --packages=external --log-level=warning --outfile=node_modules/.cache/spinning-vortex-textures.mjs && node node_modules/.cache/spinning-vortex-textures.mjs [--out <dir>]
```

- `stone-albedo.webp`: RGB, sRGB. Cold weathered stone.
- `stone-normal-rough.webp`: RGBA, linear. RGB is the OpenGL tangent-space normal, A is roughness.
- `ice-detail.webp`: RGB, linear. R is a frost mask, G ice crack detail, B a height for the stone to ice blend.

## License

These images are the project's own work and are released under CC0 1.0 Universal
(https://creativecommons.org/publicdomain/zero/1.0/).
