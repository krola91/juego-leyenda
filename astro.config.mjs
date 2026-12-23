// @ts-check
import { defineConfig, fontProviders } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  server: { port: 4330 },
  fonts: [
    {
      // Mincho con el borde de tinta ligeramente corrido, como impreso en papel
      provider: fontProviders.google(),
      name: 'Shippori Mincho B1',
      cssVariable: '--font-mincho',
      weights: [500, 800],
      styles: ['normal'],
      subsets: ['latin', 'japanese'],
      fallbacks: ['serif'],
    },
  ],
});
