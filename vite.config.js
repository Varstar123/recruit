import { defineConfig } from 'vite';

export default defineConfig({
  // Keep the supplied NEXT_PUBLIC_ variable names while building this static Vite app.
  envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        admin: 'admin.html'
      }
    }
  }
});
