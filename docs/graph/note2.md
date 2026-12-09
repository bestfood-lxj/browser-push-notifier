```mermaid
flowchart TD
    A[入口与路由层<br>src/index.ts 默认导出] --> B[Durable Object 业务层<br>ReminderDO]
    B --> C[数据结构与工具<br>ReminderRecord, Env, 工具函数]
    B --> D[外部依赖<br>@block65/webcrypto-web-push]
    B --> E[Cloudflare Durable Object 存储]
    A --> C
    A --> E
```