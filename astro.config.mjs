// @ts-check
import { defineConfig } from 'astro/config';

// Fully static: Tessera runs entirely in the browser.
// Published on GitHub Pages at https://rahul-sudha.github.io/tessera/
export default defineConfig({
  site: 'https://rahul-sudha.github.io',
  base: '/tessera',
});
