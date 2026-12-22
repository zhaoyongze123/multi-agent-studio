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

// 环境隔离：演示数据只允许在本地/隔离演示环境显式导入，禁止指向生产库或生产服务。
if ((env.NODE_ENV || '').trim() === 'production') {
  console.error('[seed:demo] 生产环境禁止导入演示数据');
  process.exit(1);
}

const port = Number(env.PORT || 3100);
const headers = {
  'Content-Type': 'application/json',
  'x-dev-role': 'admin',
};

async function seed(pathname, label) {
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    method: 'POST',
    headers,
    body: '{}',
  });
  if (!res.ok) {
    console.error(`[seed:demo] ${label}失败 HTTP ${res.status}: ${await res.text()}`);
    process.exit(1);
  }
  return res.json();
}

// 演示数据必须显式、按需加载：业务预设与 Sandbox 示例模型/Skill 分开导入，读取接口不自动填充。
const appSeed = await seed('/api/applications/demo-seed', '演示预设应用导入');
const seeded = Array.isArray(appSeed.seeded) ? appSeed.seeded : [];
console.log(
  seeded.length > 0
    ? `[seed:demo] 已导入演示预设应用: ${seeded.join(', ')}`
    : '[seed:demo] 演示预设已存在，无需重复导入',
);

const sandboxSeed = await seed('/api/sandbox/demo-seed', 'Sandbox 演示模型/Skill 导入');
const seededModels = Array.isArray(sandboxSeed.seededModels) ? sandboxSeed.seededModels : [];
const seededSkills = Array.isArray(sandboxSeed.seededSkills) ? sandboxSeed.seededSkills : [];
console.log(
  seededModels.length > 0 || seededSkills.length > 0
    ? `[seed:demo] 已导入 Sandbox 示例模型: ${seededModels.join(', ') || '无'}；示例 Skill: ${seededSkills.join(', ') || '无'}`
    : '[seed:demo] Sandbox 示例模型/Skill 已存在，无需重复导入',
);
