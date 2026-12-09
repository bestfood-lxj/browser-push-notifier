import { defineConfig, loadEnv } from 'vite';

function customServerPlugin(env) {
  const targetBase = env.VITE_WORKER_URL;
  const authToken = env.WORKER_AUTH_TOKEN;

  return {
    name: 'custom-server-plugin',
    configureServer(server) {
      server.middlewares.use('/api/reminders', async (req, res) => {
        if (!targetBase) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: 'Missing VITE_WORKER_URL' }));
          return;
        }

        try {
          const chunks = [];
          for await (const chunk of req) {
            chunks.push(chunk);
          }
          const rawBody = Buffer.concat(chunks);

          const forwardUrl = `${targetBase.replace(/\/$/, '')}/api/reminders${req.url || ''}`;
          const headers = {
            'Content-Type': req.headers['content-type'] || 'application/json',
          };
          if (authToken) {
            headers['Authorization'] = `Bearer ${authToken}`;
          }

          const init = {
            method: req.method,
            headers,
          };
          if (req.method !== 'GET' && req.method !== 'HEAD' && rawBody.length > 0) {
            init.body = rawBody;
          }

          const upstreamRes = await fetch(forwardUrl, init);
          const text = await upstreamRes.text();

          res.statusCode = upstreamRes.status;
          res.setHeader(
            'Content-Type',
            upstreamRes.headers.get('content-type') || 'application/json; charset=utf-8'
          );
          res.end(text);
        } catch (err) {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: String(err) }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  console.log("env.VITE_WORKER_URL.:")
  console.log(env.VITE_WORKER_URL)
  return {
    plugins: [customServerPlugin(env)],
  };
});
