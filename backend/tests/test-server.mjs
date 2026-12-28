import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
export const backendRoot = fileURLToPath(new URL('../', import.meta.url));
export async function freePort() {
  const s = net.createServer();
  await new Promise((resolve, reject) => { s.once('error', reject); s.listen(0, '127.0.0.1', resolve); });
  const port = s.address().port;
  await new Promise(resolve => s.close(resolve));
  return port;
}
export async function waitFor(url, child) {
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`Server exited with ${child.exitCode}`);
    try { if ((await fetch(url)).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error(`Server did not become ready: ${url}`);
}
export async function stop(child) {
  if (child.exitCode !== null) return;
  await new Promise(resolve => { child.once('exit', resolve); child.kill('SIGTERM'); });
}
export async function run(command, args, options = {}) {
  const child = spawn(command, args, { stdio: 'inherit', ...options });
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  if (code !== 0) throw new Error(`${command} exited with ${code}`);
}
/**
 * A throwaway schema inside TEST_DATABASE_URL. Tests never read DATABASE_URL or backend/.env,
 * and only ever drop the schema they created themselves.
 */
export async function createTestSchema({ migrate = true } = {}) {
  if (!process.env.TEST_DATABASE_URL) {
    throw new Error('Set TEST_DATABASE_URL to a disposable PostgreSQL database (not the application database).');
  }
  const schema = `test_${randomBytes(6).toString('hex')}`;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.searchParams.set('schema', schema);
  const env = { ...process.env, DATABASE_URL: url.toString() };
  const prismaCli = path.join(backendRoot, 'node_modules/prisma/build/index.js');
  if (migrate) await run(process.execPath, [prismaCli, 'migrate', 'deploy'], { cwd: backendRoot, env, stdio: ['ignore', 'ignore', 'inherit'] });
  return {
    url: env.DATABASE_URL,
    async drop() {
      const client = new PrismaClient({ datasourceUrl: env.DATABASE_URL });
      try { await client.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); }
      finally { await client.$disconnect(); }
    },
  };
}
export async function withApi(fn, production = false, extraEnv = {}) {
  const data = await mkdtemp(path.join(tmpdir(), 'pishneefo-test-'));
  const database = await createTestSchema();
  const port = await freePort();
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: backendRoot, stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, PORT: String(port), DATABASE_URL: database.url, BACKUP_DIR: data, SEED_ON_EMPTY: '1', NODE_ENV: production ? 'production' : 'test', ...extraEnv },
  });
  try { await waitFor(`http://127.0.0.1:${port}/api/health`, child); await fn(`http://127.0.0.1:${port}`, database.url); }
  finally { await stop(child); await database.drop(); await rm(data, { recursive: true, force: true }); }
}
