# 验证记录

> 验证日期：2026-12-31（本地环境：Windows、Node.js 24.19、pnpm 12.14.0）
> 说明：以下为本轮修改后的实际命令和结果；GitHub Actions 首次运行结果以仓库 Actions 页面为准。

| 命令 | 结果 |
|---|---|
| `pnpm lint` | 通过 |
| `pnpm sdk:typecheck` | 通过 |
| `pnpm sdk:build` | 通过，`insight.umd.js` gzip 3.72 kB |
| `pnpm sdk:test` | 8 个测试文件，48 项测试全部通过 |
| `pnpm --filter @insight/server test` | 15 项测试全部通过 |
| `pnpm --filter @insight/admin build` | 通过 |

服务端测试通过 `packages/server/tests/test-setup.js` 强制关闭 Server酱通知，测试不会向微信发送真实消息，也不连接线上数据库。
