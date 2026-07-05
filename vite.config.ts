import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 3000,
    open: true,
  },
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsDir: 'assets',
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: {
        manualChunks: {
          'phaser': ['phaser'],
          'game': [
            './src/scenes/BootScene',
            './src/scenes/StartScene',
            './src/scenes/MatchScene',
            './src/scenes/SettlementScene',
          ],
        },
      },
    },
  },
  optimizeDeps: {
    include: ['phaser'],
  },
});
