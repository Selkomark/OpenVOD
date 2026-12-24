import { mergeConfig } from 'vite';
import { stayOnReconnect } from './dev/stayOnReconnect';
import config from './vite.config';

/** The settings of vite.config.ts, for the development server that also serves OpenVOD in Docker */
export default mergeConfig(config, { plugins: [stayOnReconnect()] });
