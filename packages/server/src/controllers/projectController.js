import { pool } from '../db/pool.js'

export async function listProjects(ctx) {
  const [rows] = await pool.execute(
    'SELECT project_key AS projectKey, name FROM project ORDER BY id',
  )
  const projects = ctx.state.role === 'viewer'
    ? rows.filter((row) => ctx.state.projectKeys?.includes(row.projectKey))
    : rows
  ctx.body = { code: 0, data: projects }
}
