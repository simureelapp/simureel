import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

// Local-only dev middleware (never bundled into dist/ or Vercel production functions)
// Allows testing and recording Pro features locally on http://localhost:5173/
// Pass ?free=1 in the URL locally to preview and verify Free-user Pro gating.
function localDevProEntitlementPlugin(): Plugin {
  return {
    name: 'simureel-local-dev-entitlement',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/entitlement', (req, res) => {
        const referer = req.headers.referer ?? '';
        const simulateFree = referer.includes('free=1');
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify(
            simulateFree
              ? { active: false }
              : { active: true, keyHint: 'LOCAL-DEV' }
          )
        );
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localDevProEntitlementPlugin()],
});
