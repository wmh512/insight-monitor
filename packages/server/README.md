# @insight/server

Insight Monitor 的 Koa2 服务端：接收浏览器 SDK 上报，校验请求并将错误、性能和审计数据写入 MySQL；同时向 Vue 3 管理后台提供查询接口。

## 实际技术栈

- Node.js + Koa2
- MySQL 8
- HttpOnly 会话 Cookie 管理后台认证
- Server酱微信异常通知
- 单进程内存滑动窗口限流

当前版本不使用 Redis、JWT 或 SourceMap 还原。

## 启动

```bash
cp .env.example .env
pnpm --filter @insight/server dev
```

默认监听 `3000` 端口，上报接口为 `POST /api/report`。

## 测试

```bash
pnpm --filter @insight/server test
```

测试使用 mock 数据库，不连接真实 MySQL。
