import { defineConfig } from 'vite';

import { customerAuthConfig } from './vite.config.ts';

export default defineConfig(({ mode }) => customerAuthConfig(mode, true));
