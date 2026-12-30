import { reactRouter } from '@react-router/dev/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { bundleGraphPlugin } from './scripts/bundles/bundleGraphPlugin';

export default defineConfig({
    // bundleGraphPlugin writes build/client/bundle-graph.json, which `npm run size` reads to charge every chunk and
    // asset to its bundle (see scripts/bundles/).
    plugins: [tailwindcss(), reactRouter(), bundleGraphPlugin()],
    resolve: {
        // `~/` imports come from tsconfig.json `paths`, the single source of truth for aliases.
        tsconfigPaths: true,
    },
});
