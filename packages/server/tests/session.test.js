import assert from 'node:assert/strict'
import { test } from 'node:test'
import Koa from 'koa'
import Router from '@koa/router'
import config from '../src/config.js'
import { currentSession, login, logout, adminAuth, requireAdmin, requireProjectAccess, resetSessions } from '../src/middlewares/session.js'
import { pool } from '../src/db/pool.js'

function createApp() {
  const app = new Koa()
  const router = new Router()
  router.post('/api/auth/login', login)
  router.post('/api/auth/logout', logout)
  router.get('/api/auth/session', currentSession)
  router.get('/api/errors', adminAuth, (ctx) => { ctx.body = { code: 0 } })
  app.use(router.routes())
  return app.listen(0)
}

function mockAudit(t) {
  const original = pool.execute
  pool.execute = async () => [{ insertId: 1 }]
  t.after(() => { pool.execute = original })
}

test('登录流程：错误密码有明确 401，正确登录建立 HttpOnly 会话', async (t) => {
  mockAudit(t)
  resetSessions()
  const original = { ...config.admin }
  Object.assign(config.admin, { username: 'reviewer', password: 'test-only-password' })
  const server = createApp()
  const base = `http://127.0.0.1:${server.address().port}`
  t.after(() => { Object.assign(config.admin, original); resetSessions(); server.close() })

  const wrong = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'reviewer', password: 'wrong' }),
  })
  assert.equal(wrong.status, 401)
  assert.equal(wrong.headers.get('www-authenticate'), null)
  assert.equal((await wrong.json()).message, '用户名或密码错误')

  const response = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'reviewer', password: 'test-only-password' }),
  })
  assert.equal(response.status, 200)
  const cookie = response.headers.get('set-cookie')
  assert.match(cookie, /HttpOnly/)
  assert.match(cookie, /SameSite=Strict/)
  const session = cookie.split(';')[0]
  assert.equal((await fetch(`${base}/api/errors`, { headers: { Cookie: session } })).status, 200)

  const out = await fetch(`${base}/api/auth/logout`, { method: 'POST', headers: { Cookie: session } })
  assert.match(out.headers.get('set-cookie'), /Max-Age=0/)
  assert.equal((await fetch(`${base}/api/errors`, { headers: { Cookie: session } })).status, 401)

  const first = await fetch(`${base}/api/auth/login`, { method: 'POST', body: JSON.stringify({ username: 'reviewer', password: 'test-only-password' }) })
  const oldCookie = first.headers.get('set-cookie').split(';')[0]
  const identity = await fetch(`${base}/api/auth/session`, { headers: { Cookie: oldCookie } })
  assert.equal(identity.status, 200)
  const second = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { Cookie: oldCookie }, body: JSON.stringify({ username: 'reviewer', password: 'test-only-password' }) })
  assert.equal(second.status, 200, '已登录用户切换账号不应被误报为会话失效')
  assert.equal((await fetch(`${base}/api/errors`, { headers: { Cookie: oldCookie } })).status, 401)
  const newCookie = second.headers.get('set-cookie').split(';')[0]
  assert.equal((await fetch(`${base}/api/errors`, { headers: { Cookie: newCookie } })).status, 200)
})

test('登录流程：跨站请求拒绝，失败次数受限', async (t) => {
  mockAudit(t)
  resetSessions()
  const original = { ...config.admin }
  Object.assign(config.admin, { username: 'reviewer', password: 'test-only-password' })
  const server = createApp()
  const base = `http://127.0.0.1:${server.address().port}`
  t.after(() => { Object.assign(config.admin, original); resetSessions(); server.close() })
  const crossSite = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { Origin: 'https://attacker.example' }, body: '{}',
  })
  assert.equal(crossSite.status, 403)
  const sameSite = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { Origin: base }, body: '{}',
  })
  assert.equal(sameSite.status, 401)
  for (let i = 0; i < 5; i += 1) {
    await fetch(`${base}/api/auth/login`, { method: 'POST', body: '{}' })
  }
  const limited = await fetch(`${base}/api/auth/login`, { method: 'POST', body: '{}' })
  assert.equal(limited.status, 429)
})

test('HTTPS 代理：仅在明确启用且 Nginx 声明 HTTPS 时设置 Secure Cookie', async (t) => {
  mockAudit(t)
  resetSessions()
  const original = { ...config.admin }
  const originalTrust = config.trustProxyHttps
  Object.assign(config.admin, { username: 'reviewer', password: 'test-only-password' })
  config.trustProxyHttps = true
  const server = createApp()
  const base = `http://127.0.0.1:${server.address().port}`
  t.after(() => {
    Object.assign(config.admin, original)
    config.trustProxyHttps = originalTrust
    resetSessions()
    server.close()
  })

  const secureLogin = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'X-Forwarded-Proto': 'https' },
    body: JSON.stringify({ username: 'reviewer', password: 'test-only-password' }),
  })
  assert.match(secureLogin.headers.get('set-cookie'), /; Secure/)

  const httpLogin = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'X-Forwarded-Proto': 'http' },
    body: JSON.stringify({ username: 'reviewer', password: 'test-only-password' }),
  })
  assert.doesNotMatch(httpLogin.headers.get('set-cookie'), /; Secure/)
})

test('viewer：只能查看白名单项目，且不能修改 issue 状态', async (t) => {
  mockAudit(t)
  resetSessions()
  const originalAdmin = { ...config.admin }
  const originalViewer = { ...config.viewer }
  Object.assign(config.admin, { username: 'admin', password: 'admin-password' })
  Object.assign(config.viewer, {
    username: 'viewer',
    password: 'viewer-password',
    projectKeys: ['demo_project_key_001', 'portfolio'],
    expiresAt: Date.now() + 60_000,
  })

  const app = new Koa()
  const router = new Router()
  router.post('/api/auth/login', login)
  router.get('/api/errors', adminAuth, requireProjectAccess, (ctx) => { ctx.body = { code: 0 } })
  router.patch('/api/issues/:fingerprint', adminAuth, requireAdmin, (ctx) => { ctx.body = { code: 0 } })
  app.use(router.routes())
  const server = app.listen(0)
  const base = `http://127.0.0.1:${server.address().port}`
  t.after(() => {
    Object.assign(config.admin, originalAdmin)
    Object.assign(config.viewer, originalViewer)
    resetSessions()
    server.close()
  })

  const viewerLogin = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'viewer', password: 'viewer-password' }),
  })
  assert.equal(viewerLogin.status, 200)
  const viewerBody = await viewerLogin.json()
  assert.equal(viewerBody.data.role, 'viewer')
  assert.deepEqual(viewerBody.data.projectKeys, ['demo_project_key_001', 'portfolio'])
  const viewerCookie = viewerLogin.headers.get('set-cookie').split(';')[0]

  for (const projectKey of ['demo_project_key_001', 'portfolio']) {
    const allowed = await fetch(`${base}/api/errors?projectKey=${projectKey}`, { headers: { Cookie: viewerCookie } })
    assert.equal(allowed.status, 200)
  }

  const forbiddenProject = await fetch(`${base}/api/errors?projectKey=private_project`, { headers: { Cookie: viewerCookie } })
  assert.equal(forbiddenProject.status, 403)

  const mutation = await fetch(`${base}/api/issues/demo-fingerprint`, {
    method: 'PATCH', headers: { Cookie: viewerCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'resolved' }),
  })
  assert.equal(mutation.status, 403)
  assert.match((await mutation.json()).message, /只读演示账号不能修改数据/)

  const adminLogin = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin-password' }),
  })
  assert.equal(adminLogin.status, 200)
  const adminCookie = adminLogin.headers.get('set-cookie').split(';')[0]
  const adminMutation = await fetch(`${base}/api/issues/demo-fingerprint`, {
    method: 'PATCH', headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'resolved' }),
  })
  assert.equal(adminMutation.status, 200)
})
