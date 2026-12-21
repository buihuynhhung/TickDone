import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: process.env.SITE_URL || 'https://tickdone.vercel.app',
  devToolbar: { enabled: false },
  vite: { plugins: [tailwindcss()] },
});
