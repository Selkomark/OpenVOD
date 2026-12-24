import { mergeConfig } from 'vite';
import config from './vite.config';

/**
 * The settings of vite.config.ts, for the finished build.
 * All code is in one file: a page that is open during an update would no longer find its other parts, such as the player.
 */
export default mergeConfig(config, { build: { rollupOptions: { output: { inlineDynamicImports: true } } } });
