# 项目调用关系图

本目录由静态分析生成，覆盖 `index.ts`（后端）、`index.html`（前端）、`api_test.ts` 与 `e2e_spec.ts`（测试）。

## 文件说明

| 文件 | 内容 |
| --- | --- |
| `01-architecture.mmd` | 模块架构总览，按文件与外部依赖聚合，边上的数字为调用条数 |
| `02-backend-call-flow.mmd` | 后端调用流：Worker 入口 → Durable Object → 存储 / 推送 |
| `03-frontend-call-flow.mmd` | 前端调用流：事件 → 函数 → HTTP / DOM / 浏览器 API |
| `04-test-flow.mmd` | 测试调用流：两套测试覆盖的入口 |
| `05-full-graph.mmd` | 全部节点与调用边，图较大，适合搜索而非阅读 |
| `graph.json` | 原始图数据（节点与边），可用于二次处理 |
| `viewer.html` | 把以上 5 个图渲染在一个页面中，用浏览器直接打开即可 |

## 模块架构

```mermaid
flowchart LR
  FE["index.html 前端页面"]
  BE["index.ts Worker + Durable Object"]
  AT["api_test.ts"]
  E2E["e2e_spec.ts"]
  HTTP(["HTTP /api/reminders"])
  STO(["DO Storage"])
  BROW(["浏览器 API"])
  UI(["Playwright 操作"])
  FE -->|HTTP| HTTP
  HTTP ==> BE
  BE --> STO
  FE --> BROW
  AT -->|直接调用 worker.fetch / DO 方法| BE
  E2E --> UI
  UI -.->|驱动页面| FE
```

## 关键调用链（文字版）

**创建 / 更新提醒**
前端表单 `submit` → `HTTP POST|PUT /api/reminders[/{id}]` → `worker.fetch`（鉴权）→ `ReminderDO.fetch` → `handleCreate` / `handleUpdate` → `DO Storage.put` → `rescheduleAlarm` → `getNextDueTime` → `DO Storage.setAlarm`。

**删除提醒**
`HTTP DELETE` → `handleDelete` → `DO Storage.delete` → `rescheduleAlarm`。

**查询下次执行时间**
页面加载或刷新 → `loadReminders` → `loadNextAlarm` → `HTTP GET /api/reminders/next-alarm` → `handleGetNextAlarm` → `DO Storage.getAlarm`。

**到点推送**
运行时触发 `ReminderDO.alarm`（代码中不存在显式调用，图中无入边属于正常情况）→ 遍历 `multiRemind` 与单次提醒 → `buildPushPayload` → `fetch(endpoint)` → 失败的订阅通过 `purgeExpiredSubscription` 清理 → `rescheduleAlarm` 重新设定下一次 alarm。

## 说明与限制

- 本图由 TypeScript 编译器 API 做静态分析得到，不依赖运行时。
- 未能使用 `graphify`：该工具在本环境的 PyPI / npm 中均无法安装（npm 上的同名包是无关项目）。若需要 graphify 的格式，可以把 `graph.json` 转换为其输入格式。
- 分析基于 `/mnt/project` 中的源码，并已应用前几轮的改动（`next-alarm` 接口、`getNextDueTime`、修正后的 `rescheduleAlarm`、测试中的 `getAlarm` mock）。
- 动态派发（如 `alarm`、`fetch` 的入口）由运行时调用，所以它们在图中没有显式的入边。
- 前端与 e2e 之间的关系是“e2e 驱动页面”，不能精确映射到具体的 DOM 事件，因此 UI 节点统一连到 `index.html` 模块。
