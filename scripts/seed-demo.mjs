#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

function loadEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  const fileEnv = {};
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq > 0) fileEnv[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
    }
  }
  return { ...fileEnv, ...process.env };
}

const env = loadEnv();
const port = Number(env.PORT || 3100);

const res = await fetch(`http://127.0.0.1:${port}/api/applications/demo-seed`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-dev-role': 'admin',
  },
  body: '{}',
});

if (!res.ok) {
  console.error(`[seed:demo] 初始化失败 HTTP ${res.status}: ${await res.text()}`);
  process.exit(1);
}

const body = await res.json();
const seeded = Array.isArray(body.seeded) ? body.seeded : [];
console.log(
  seeded.length > 0
    ? `[seed:demo] 已导入演示预设应用: ${seeded.join(', ')}`
    : '[seed:demo] 演示预设已存在，无需重复导入',
);
