# 浏览器到点提醒（Vite + Cloudflare Worker + Durable Object）

基于浏览器 Web Push 订阅能力与 Cloudflare Durable Object Alarms 实现的定时提醒工具。

---

## 1. 前端开发（Vite）需要配置哪些环境变量

在前端项目根目录创建 `.env.local`（不要提交到 Git），配置以下变量：

| 变量名 | 是否带 `VITE_` 前缀 | 作用 | 使用位置 |
| :--- | :--- | :--- | :--- |
| `VITE_VAPID_PUBLIC_KEY` | 是 | Web Push VAPID **公钥**（Base64URL 格式），用于前端调用 `pushManager.subscribe()` | 浏览器端 `index.html`（会打包进前端代码，可公开） |
| `VITE_WORKER_URL` | 是 | Cloudflare Worker 的目标地址（本地调试填 `http://127.0.0.1:8787`，线上填 `https://xxx.workers.dev`） | Vite 开发插件 `vite.config.js` |
| `WORKER_AUTH_TOKEN` | **否** | 调用 Worker 接口的鉴权令牌（由 Vite 插件在 Node 侧注入请求头，避免暴露给浏览器） | 仅 Vite 开发插件 `vite.config.js` |

**`.env.local` 示例：**
```env
VITE_VAPID_PUBLIC_KEY=BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U
VITE_WORKER_URL=http://127.0.0.1:8787
WORKER_AUTH_TOKEN=your-secret-api-token
```

---

## 2. Cloudflare Worker 本地运行（`wrangler dev`）需要配置哪些环境变量

在 Worker 项目根目录创建 `.dev.vars`（Wrangler 本地开发专用的密钥文件，同样应加入 `.gitignore`），配合 `wrangler.toml` 使用：

### 2.1 `.dev.vars`（敏感密钥，本地运行自动加载）
| 变量名 | 必填 | 作用 |
| :--- | :--- | :--- |
| `VAPID_PUBLIC_KEY` | 是 | 与前端一致的 VAPID 公钥 |
| `VAPID_PRIVATE_KEY` | 是 | VAPID **私钥**（Base64URL 格式），用于签发 Web Push JWT（严禁放到前端） |
| `WORKER_AUTH_TOKEN` | 建议 | 与前端 `.env.local` 中一致的接口鉴权令牌；未设置时 Worker 默认放行 |

**`.dev.vars` 示例：**
```env
VAPID_PUBLIC_KEY=BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U
VAPID_PRIVATE_KEY=UUxI4O8-FbRouAevSmBQ6o18hgE4nSG3qwvJTfKc-ls
WORKER_AUTH_TOKEN=your-secret-api-token
```

### 2.2 `wrangler.toml`（非敏感普通变量）
* `VAPID_SUBJECT`：已在 `wrangler.toml` 的 `[vars]` 中配置，格式为 `mailto:你的邮箱` 或 `https://你的域名`。

---

## 3. 执行 `wrangler deploy` 后，环境变量会在平台持续存在吗？

**分两类情况，行为不同：**

1. **普通变量（`wrangler.toml` 中的 `[vars]`）——会随每次部署同步并持续存在**
   * `wrangler deploy` 会将 `wrangler.toml` 里 `[vars]` 定义的变量（如 `VAPID_SUBJECT`）发布到 Cloudflare 平台并持续保留。
   * 注意：如果后续从 `wrangler.toml` 的 `[vars]` 中删掉某个变量并再次 `wrangler deploy`，该普通变量也会从线上移除。

2. **加密密钥（Secrets）——上传后会在平台持续存在，且不会因后续 `wrangler deploy` 丢失**
   * 本地 `.dev.vars` **不会**在 `wrangler deploy` 时自动上传到线上。部署到生产环境前，需要通过命令行单独写入一次 Secret：
     ```bash
     npx wrangler secret put VAPID_PUBLIC_KEY
     npx wrangler secret put VAPID_PRIVATE_KEY
     npx wrangler secret put WORKER_AUTH_TOKEN
     ```
   * **持续性**：一旦通过 `wrangler secret put`（或在 Cloudflare 控制台 Variables and Secrets 中）设置完成，这些 Secret 会加密保存在 Cloudflare 平台中。**后续无论执行多少次 `wrangler deploy` 更新代码，已设置的 Secret 都会持续保留**，无需每次重新输入（除非你主动执行 `wrangler secret delete` 删除或重新覆盖）。

---

## 4. 快速启动流程

1. **启动 Worker 本地服务**：
   ```bash
   npm install @block65/webcrypto-web-push
   npx wrangler dev
   ```
2. **启动前端 Vite 开发服务**：
   ```bash
   npm run dev
   ```
3. **创建提醒**：浏览器打开 Vite 地址，点击“确认订阅浏览器通知”，填写时间与内容保存后即可关闭 Vite 开发服务（保持浏览器运行，到点由 Cloudflare Durable Object 触发推送）。