import { defineConfig, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

const devApiTarget = process.env.VITE_DEV_PROXY_TARGET || 'http://127.0.0.1:3001';

const backendProxyErrorHandler: NonNullable<ProxyOptions['configure']> = (
  proxy
) => {
  proxy.on('error', (_err, _req, res) => {
    if ('writeHead' in res && !res.headersSent) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error:
            'Local backend server (port 3001) is not running. Start the full stack with "npm run dev".',
        })
      );
    }
  });
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: devApiTarget,
        changeOrigin: true,
        configure: backendProxyErrorHandler,
      },
      '/health': {
        target: devApiTarget,
        changeOrigin: true,
        configure: backendProxyErrorHandler,
      },
    },
  },
});
