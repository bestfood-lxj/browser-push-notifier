import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// 统一的端口和地址
const API_PORT = 8787;
const WEB_PORT = 5173;

const API_URL = `http://localhost:${API_PORT}`;
const WEB_URL = `http://localhost:${WEB_PORT}`;

// webServer 的 env 只作用于被启动的子进程，测试代码拿不到。
// 所以把地址写入当前进程的 process.env，测试 worker 会继承这些变量。
process.env.API_URL = API_URL;
process.env.BASE_URL = WEB_URL;


export default  defineConfig({
  timeout: 30_000,
  retries: process.env.CI ? 2 : 0,

  use: {
    baseURL: WEB_URL,
    trace: 'on-first-retry',
  },

  projects: [
    { name: 'chromium', },
  ],

  // 同时启动 3 个服务，每个都有独立的 env
  webServer: [
    {
      name: 'web',
      command: `pnpm exec vite dev --mode e2e --port ${WEB_PORT}`,
      cwd: path.resolve(__dirname),
      env: {
        NODE_ENV: 'e2e',
      },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      stdout: 'pipe',
      stderr: 'pipe',
    },
    {
      name: 'api',
      command: `pnx wrangler dev --port ${API_PORT}`,
      cwd: path.resolve(__dirname),
      env: {
        NODE_ENV: 'development',
      },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      stdout: 'pipe',
      stderr: 'pipe',
    }
  ],
});