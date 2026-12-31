# 架构设计 · Insight Monitor

> 更新日期：2026-12-31
> 本文档描述当前主分支实际实现，不包含早期规划中未实施的能力。

## 1. 系统总览

![架构图](images/architecture.png)

```text
业务网页 -> 浏览器 SDK -> Koa 服务端 -> MySQL
Vue 3 管理后台 -> Koa 服务端
Koa 服务端 -> Server酱 -> 微信
```

系统由三个运行部分组成：

- **浏览器 SDK**：运行在被监控网页中，采集错误和性能数据，批量上报到服务端。
- **Koa 服务端**：基于仓库依赖 Koa 3，接收上报、校验请求、写入 MySQL，并向管理后台提供查询接口。
- **Vue 3 管理后台**：管理员登录后按项目查看错误、性能和操作审计数据。

## 2. 模块职责

### 2.1 SDK（`packages/sdk`）

| 模块 | 职责 |
|---|---|
| `src/index.ts` | SDK 初始化与模块串联 |
| `src/core/error.ts` | JS 运行时错误、Promise 未处理拒绝、资源加载失败采集 |
| `src/core/performance.ts` | FP、FCP、LCP 性能指标采集 |
| `src/report/queue.ts` | 上报队列、批量发送、失败暂存与补发 |
| `src/report/transport.ts` | 浏览器上报传输 |
| `src/utils/*` | 设备信息、UUID、指纹和安全工具 |

SDK 用 TypeScript 编写，构建产物为浏览器可运行的 JavaScript，不依赖运行时框架。

### 2.2 服务端（`packages/server`）

| 模块 | 职责 |
|---|---|
| `routes` / `controllers` | HTTP 路由、参数解析和响应 |
| `middlewares` | 会话认证、CORS、限流、请求体保护 |
| `utils/validateReport.js` | 上报数据字段校验 |
| `utils/notifier.js` | Server酱微信通知 |
| `db/pool.js` | MySQL 连接池 |
| `services/auditService.js` | 管理操作审计 |
| `jobs/auditRetention.js` | 审计日志定期清理 |

服务端当前使用单进程内存会话和单进程内存滑动窗口限流。服务重启后会话失效、限流计数清零。

### 2.3 管理后台（`packages/admin`）

| 模块 | 职责 |
|---|---|
| `views/LoginView.vue` | 管理后台登录（admin / viewer） |
| `views/ErrorList.vue` | 错误列表 |
| `views/ErrorDetail.vue` | 错误详情 |
| `views/Stats.vue` | 概览统计 |
| `views/PerfDashboard.vue` | FP / FCP / LCP 性能看板 |
| `views/AuditLogs.vue` | 操作审计查询 |
| `stores/session.ts` | 当前登录状态 |
| `stores/project.ts` | 项目切换 |

管理后台使用 HttpOnly 会话 Cookie，不使用 JWT，也不在浏览器中保存管理员密码。

## 3. 数据流

### 3.1 错误与性能上报

1. 业务网页加载 SDK 并调用 `InsightSDK.init()`。
2. SDK 捕获错误或性能指标，组装上报数据并进入队列。
3. 达到批量条件后发送到 `POST /api/report`。
4. 服务端校验上报 token、字段类型、请求体大小、CORS 来源和频率限制。
5. 数据写入 MySQL；失败请求不会影响业务页面。
6. Server酱根据 issue 状态和冷却策略发送微信通知。

### 3.2 管理后台查询

1. 用户通过登录页提交账号和密码，服务端区分管理员与只读查看角色。
2. 服务端校验成功后写入 HttpOnly 会话 Cookie。
3. 管理后台携带会话请求错误、性能和审计接口。
4. 服务端按 `projectKey` 过滤数据并返回结果。

## 4. 数据模型

当前数据库表：

- `project`：项目基础信息与项目标识；
- `error_report`：错误明细；
- `issue`：错误指纹的生命周期状态、出现次数和通知计数；
- `perf_report`：FP / FCP / LCP 性能明细；
- `audit_logs`：登录、退出和操作审计记录。

建表脚本见 `docs/schema.sql`；已有数据库的升级脚本见 `docs/migrate-issue.sql` 和 `packages/server/scripts/migrate-audit-logs.sql`。

## 5. 安全与运行边界

- 上报接口使用 token 校验；管理后台使用独立管理员账号和 HttpOnly 会话 Cookie。
- CORS 使用白名单配置，不依赖浏览器端隐藏按钮做权限控制。
- 上报请求有 64 KiB / 20 条限制，并按项目和 IP 做单进程限流。
- 审计日志不记录密码、Cookie、Session ID 或上报 token。
- 当前版本不使用 Redis、JWT 或 SourceMap 还原。
- 当前版本提供只读查看角色（viewer），仅能查看指定项目；不宣称完整多租户隔离。
- 当前版本面向个人站点使用，管理权限为单管理员，另提供只读查看角色；不提供商业级 SLA。
