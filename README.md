# Insight Monitor · 前端错误与性能监控平台
[![CI](https://github.com/wmh512/insight-monitor/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/wmh512/insight-monitor/actions/workflows/ci.yml)

> 面向个人站点和小型 Web 项目的轻量前端监控实践项目：浏览器 SDK 采集错误与性能指标，Koa 服务端接收和查询数据，Vue 3 管理后台展示结果，并支持 Server酱微信异常通知。

这是一个用于学习前端监控原理的个人项目，不替代 Sentry 等成熟产品的完整能力。

## 在线入口

- SDK Demo（公开，无需登录）：https://wmh512zzj622.cn/sdk/demo/
- 管理后台：https://wmh512zzj622.cn/login（管理员需授权；只读角色可查看指定项目）
- 作品集接入展示：https://work.wmh512zzj622.cn/
- 源码仓库：https://github.com/wmh512/insight-monitor

## 项目截图

![登录页](docs/images/login.png)

![SDK Demo](docs/images/sdk-demo.png)

> 这里只展示无需登录的登录页和 SDK Demo；错误列表与性能看板可登录后查看，审计页面仅管理员可用，因此不在公开 README 中展示内部数据。

## 这是什么

Insight Monitor 由三部分组成：

1. **insight-sdk**：TypeScript 编写、构建为浏览器可运行 JavaScript 的零运行时依赖 SDK，采集 JS 运行时异常、Promise 未处理拒绝、资源加载失败与 FP / FCP / LCP 性能指标。
2. **server**：Node.js + Koa 服务端，负责上报接收、参数校验、项目鉴权、CORS 白名单、请求限流、MySQL 入库和查询。
3. **admin**：Vue 3 + TypeScript + Element Plus + ECharts 管理后台，提供错误列表、错误详情、概览统计、性能看板和操作审计。

异常通知通过 Server酱发送到微信；未配置 `SCT_SENDKEY` 时通知会静默关闭，不影响上报主链路。

## 当前实现

- 采集 JS 运行时异常、Promise 未处理拒绝和资源加载失败；
- 采集 FP、FCP、LCP 性能指标；
- 相似错误归并、批量上报和失败暂存重发；
- 上报接口 token 校验，单次限制 64 KiB / 20 条；
- CORS 来源白名单、按项目和 IP 的单进程内存限流；
- 按项目查询错误列表、错误详情、概览统计和性能数据；
- 错误 issue 状态流转：标记已解决、重新打开和复发提醒；
- 管理后台登录、退出、会话保持和操作审计；
- 只读查看角色（viewer）按项目白名单访问，无任何写权限；
- Server酱微信通知，同一指纹 24 小时冷却；
- Nginx + PM2 + MySQL 部署，HTTPS 已启用。

## 技术栈

| 层 | 技术 |
|---|---|
| SDK | TypeScript、Vite，零运行时依赖，构建为浏览器 JavaScript |
| 服务端 | Node.js、Koa 3、MySQL 8 |
| 管理后台 | Vue 3、TypeScript、Element Plus、ECharts |
| 部署 | Nginx、PM2 |
| 通知 | Server酱微信推送 |

## 架构与数据流

![架构图](docs/images/architecture.png)

```text
业务网页 -> 浏览器 SDK -> Koa 服务端 -> MySQL
Vue 3 管理后台 -> Koa 服务端
Koa 服务端 -> Server酱 -> 微信
```

错误上报的基本链路是：浏览器 SDK 捕获错误或性能指标 → 进入上报队列 → 批量发送到 `/api/report` → 服务端校验 token、字段、请求体大小和来源 → 写入 MySQL → 管理后台按项目查询展示 → Server酱按通知策略推送微信。

## 本地运行

### 环境要求

- Node.js 20.19+ 或 22.12+（当前开发环境使用 Node.js 24.19 验证）
- pnpm 12.14.0（使用仓库内的 `pnpm-lock.yaml`）
- MySQL 8

### 安装依赖

```bash
pnpm install
```

### 初始化数据库

新建数据库时执行：

```bash
mysql -u root -p < docs/schema.sql
mysql -u root -p insight_monitor < packages/server/scripts/migrate-audit-logs.sql
```

如果数据库已经存在，按需执行 `docs/migrate-issue.sql` 和 `packages/server/scripts/migrate-audit-logs.sql`。

### 配置服务端

复制环境变量模板并填写本地配置：

```bash
cd packages/server
cp .env.example .env
```

至少需要配置 `DB_HOST`、`DB_PORT`、`DB_USER`、`DB_PASSWORD`、`DB_NAME`、`REPORT_TOKEN`、`ADMIN_USERNAME` 和 `ADMIN_PASSWORD`。可选配置 `VIEWER_USERNAME`、`VIEWER_PASSWORD`、`VIEWER_PROJECT_KEYS` 与 `VIEWER_EXPIRES_AT` 可启用只读查看角色；`SCT_SENDKEY` 是可选的微信通知配置，本地调试可留空。

启动服务端：

```bash
pnpm --filter @insight/server dev
```

默认端口为 `3000`，上报接口为 `POST /api/report`。

### 运行 SDK Demo

```bash
pnpm sdk:build
```

将 `packages/sdk` 作为静态目录提供服务，打开 `/demo/`。Demo 的上报配置位于 `packages/sdk/demo/config.js`。

### 启动管理后台

```bash
pnpm --filter @insight/admin dev
```

本地开发时，将 `packages/admin/.env` 中的 `VITE_API_BASE_URL` 指向服务端地址，例如 `http://localhost:3000`。生产构建默认使用同源 `/api`。

## 测试与构建

测试构成：

- SDK：48 项测试
- 服务端：15 项测试
- 合计：63 项自动化测试

常用命令：

```bash
pnpm lint
pnpm sdk:typecheck
pnpm sdk:build
pnpm sdk:test
pnpm --filter @insight/server test
pnpm --filter @insight/admin build
```

服务端测试使用 mock 数据库，不依赖真实 MySQL，也不会连接线上数据库。GitHub Actions 使用 Linux 环境执行 CI；本轮本地验证记录见 [docs/VERIFICATION.md](docs/VERIFICATION.md)，最终测试状态以 Actions 的实际运行记录为准。

## 项目边界

- 面向个人站点使用，管理权限为单管理员，另提供只读查看角色；不提供商业级 SLA 或企业级运维承诺；
- 管理后台使用 HttpOnly 会话 Cookie，不使用 JWT；
- 不使用 Redis；
- 不包含 SourceMap 还原；
- 提供只读查看角色（viewer），仅可查看指定项目的数据，无任何写权限；
- 项目 ID 用于区分项目数据，不宣传为完整多租户权限隔离；
- 会话和限流均为单进程内存实现，服务重启后会失效；
- SDK 只面向普通网页，不采集微信小程序数据；
- 当前性能数据样本有限，不据此宣称大规模性能结论。

## 文档索引

- [架构说明](docs/ARCHITECTURE.md)
- [使用说明](docs/使用说明.md)
- [部署说明](docs/DEPLOYMENT.md)
- [域名与 HTTPS](docs/DOMAIN_HTTPS.md)
- [管理审计](docs/ADMIN_AUDIT.md)
- [作品集接入记录](docs/PORTFOLIO_MONITORING.md)
- [性能基准记录](docs/BENCHMARK.md)
- [本地验证记录](docs/VERIFICATION.md)
- [早期 PRD（历史规划）](docs/archive/PRD-initial.md)
- [早期 TASKS（历史规划）](docs/archive/TASKS-initial.md)

## License

MIT
