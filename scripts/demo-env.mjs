#!/usr/bin/env node
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { formatCleanupSummary, resetAcceptanceData } from './cleanup-test-data.mjs';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const RUNTIME_DIR = path.join(ROOT_DIR, '.runtime');
const PID_DIR = path.join(RUNTIME_DIR, 'pids');
const LOG_DIR = path.join(RUNTIME_DIR, 'logs');

function loadEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  const fileEnv = {};
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq > 0) {
        fileEnv[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
      }
    }
  }
  return { ...fileEnv, ...process.env };
}

const env = loadEnv();
const FRONTEND_PORT = Number(env.FRONTEND_PORT || 5175);
const BACKEND_PORT = Number(env.PORT || 3100);
const AGENT_PORT = Number(env.A2A_TEST_SERVICE_PORT || 4100);

const SERVICES = [
  {
    name: 'agent-test-service',
    command: 'node',
    args: ['apps/agent-test-service/dist/main.js'],
    healthUrl: `http://127.0.0.1:${AGENT_PORT}/health`,
    port: AGENT_PORT,
  },
  {
    name: 'backend',
    command: 'node',
    args: ['apps/backend/dist/main.js'],
    healthUrl: `http://127.0.0.1:${BACKEND_PORT}/api/health`,
    port: BACKEND_PORT,
  },
  {
    name: 'frontend',
    command: 'pnpm',
    args: ['--filter', '@studio/frontend', 'exec', 'vite', '--host', '127.0.0.1', '--port', String(FRONTEND_PORT), '--strictPort'],
    healthUrl: `http://127.0.0.1:${FRONTEND_PORT}/`,
    port: FRONTEND_PORT,
  },
];

function ensureDirs() {
  fs.mkdirSync(PID_DIR, { recursive: true });
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

function isPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readPid(name) {
  const pidFile = path.join(PID_DIR, `${name}.pid`);
  if (!fs.existsSync(pidFile)) return null;
  const pid = Number(fs.readFileSync(pidFile, 'utf8').trim());
  if (!Number.isFinite(pid) || pid <= 0) return null;
  return isPidAlive(pid) ? pid : null;
}

async function checkUrl(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForHealth(url, timeoutMs = 25_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await checkUrl(url)) return true;
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

function ensurePostgres() {
  try {
    execSync('pg_isready', { stdio: 'ignore' });
  } catch {
    console.log('[env] PostgreSQL 未运行，尝试通过 Homebrew 启动 postgresql@16...');
    execSync('brew services start postgresql@16', { stdio: 'inherit' });
    execSync('sleep 2');
    execSync('pg_isready', { stdio: 'inherit' });
  }

  // 从 DATABASE_URL / DBOS_SYSTEM_DATABASE_URL 推导数据库名，支持隔离空白验收库
  const dbNames = [];
  for (const key of ['DATABASE_URL', 'DBOS_SYSTEM_DATABASE_URL']) {
    try {
      const parsed = new URL(env[key] || '');
      const name = parsed.pathname.replace(/^\//, '');
      if (name && /^[a-zA-Z0-9_]+$/.test(name) && !dbNames.includes(name)) dbNames.push(name);
    } catch {
      // ignore invalid URL, fallback below
    }
  }
  if (dbNames.length === 0) dbNames.push('multi_agent_studio', 'multi_agent_studio_dbos');

  for (const dbName of dbNames) {
    try {
      const exists = execSync(
        `psql -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='${dbName}'"`,
        { encoding: 'utf8' },
      ).trim();
      if (exists !== '1') {
        execSync(`psql -d postgres -c "CREATE DATABASE ${dbName};"`, { stdio: 'inherit' });
      }
    } catch (err) {
      console.error(`[env] 检查/创建数据库 ${dbName} 失败:`, err.message);
      throw err;
    }
  }
}

async function cmdInit() {
  ensureDirs();
  ensurePostgres();
  console.log('[env] 构建共享包、A2A 测试服务与后端...');
  execSync(
    'pnpm --filter "./packages/*" build && pnpm --filter @studio/agent-test-service build && pnpm --filter @studio/backend build',
    { cwd: ROOT_DIR, stdio: 'inherit' },
  );
  console.log('[env] 初始化完成。');
}

async function cmdStart() {
  ensureDirs();
  ensurePostgres();

  for (const svc of SERVICES) {
    const existingPid = readPid(svc.name);
    if (existingPid && (await checkUrl(svc.healthUrl))) {
      console.log(`[env] ${svc.name} 已在运行 (PID ${existingPid}, port ${svc.port})`);
      continue;
    }

    const logFile = path.join(LOG_DIR, `${svc.name}.log`);
    const out = fs.openSync(logFile, 'a');
    const child = spawn(svc.command, svc.args, {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        ...env,
        ...(svc.name === 'frontend'
          ? {
              VITE_API_PROXY_TARGET:
                env.VITE_API_PROXY_TARGET || `http://127.0.0.1:${BACKEND_PORT}`,
            }
          : {}),
      },
      detached: true,
      stdio: ['ignore', out, out],
    });
    child.unref();

    fs.writeFileSync(path.join(PID_DIR, `${svc.name}.pid`), String(child.pid));
    const healthy = await waitForHealth(svc.healthUrl);
    if (!healthy) {
      throw new Error(`${svc.name} 启动超时，请查看日志: ${logFile}`);
    }
    console.log(`[env] ${svc.name} 已就绪 (PID ${child.pid}) -> ${svc.healthUrl}`);
  }

  console.log(`\n[env] 本地演示环境已就绪:`);
  console.log(`  - 前端工作台: http://127.0.0.1:${FRONTEND_PORT}`);
  console.log(`  - 后端 API:   http://127.0.0.1:${BACKEND_PORT}/api/health`);
  console.log(`  - A2A 测试服务: http://127.0.0.1:${AGENT_PORT}/health`);
}

async function cmdStop() {
  ensureDirs();
  for (const svc of [...SERVICES].reverse()) {
    const pidFile = path.join(PID_DIR, `${svc.name}.pid`);
    const pid = readPid(svc.name);
    if (pid) {
      try {
        process.kill(pid, 'SIGTERM');
        console.log(`[env] 已停止 ${svc.name} (PID ${pid})`);
      } catch {
        // ignore
      }
    }
    if (fs.existsSync(pidFile)) fs.unlinkSync(pidFile);
  }
}

async function cmdHealth() {
  let pgOk;
  try {
    execSync('pg_isready', { stdio: 'ignore' });
    pgOk = true;
  } catch {
    pgOk = false;
  }

  console.log(`PostgreSQL (5432): ${pgOk ? 'UP' : 'DOWN'}`);
  let allOk = pgOk;

  for (const svc of SERVICES) {
    const pid = readPid(svc.name);
    const ok = await checkUrl(svc.healthUrl);
    if (!ok) allOk = false;
    console.log(
      `${svc.name.padEnd(20)} port=${svc.port} pid=${pid ?? '-'} status=${ok ? 'UP' : 'DOWN'} (${svc.healthUrl})`,
    );
  }

  if (!allOk) process.exit(1);
}

async function cmdClean() {
  ensurePostgres();
  const result = resetAcceptanceData();
  console.log(formatCleanupSummary('env:clean', result));
}

function cmdLogs() {
  ensureDirs();
  for (const svc of SERVICES) {
    const logFile = path.join(LOG_DIR, `${svc.name}.log`);
    console.log(`=== ${svc.name} (${logFile}) ===`);
    if (fs.existsSync(logFile)) {
      const lines = fs.readFileSync(logFile, 'utf8').trim().split('\n');
      console.log(lines.slice(-30).join('\n'));
    } else {
      console.log('(暂无日志)');
    }
    console.log('');
  }
}

const sub = process.argv[2] ?? 'health';
switch (sub) {
  case 'init':
    await cmdInit();
    break;
  case 'start':
    await cmdStart();
    break;
  case 'stop':
    await cmdStop();
    break;
  case 'restart':
    await cmdStop();
    await new Promise((r) => setTimeout(r, 800));
    await cmdStart();
    break;
  case 'health':
    await cmdHealth();
    break;
  case 'logs':
    cmdLogs();
    break;
  case 'clean':
    await cmdClean();
    break;
  default:
    console.error(`未知命令: ${sub}`);
    process.exit(1);
}
