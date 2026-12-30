# @insight/admin

Insight Monitor 的 Vue 3 管理后台，提供登录、项目切换、错误列表、错误详情、概览统计、性能看板和操作审计。

## 技术栈

- Vue 3 + TypeScript
- Element Plus
- ECharts
- Vite

## 开发

```bash
pnpm --filter @insight/admin dev
```

本地开发时通过 `VITE_API_BASE_URL` 指向服务端地址；生产构建默认使用同源 `/api`，由 Nginx 反向代理。
