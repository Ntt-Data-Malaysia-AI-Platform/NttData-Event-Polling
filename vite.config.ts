import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base works for GitHub Pages project sites (user.github.io/repo/) and
// custom domains alike. The app uses hash routing, so no 404.html trick is needed.
export default defineConfig({
  base: './',
  plugins: [react()],
});
