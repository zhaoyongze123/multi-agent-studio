/**
 * Native Capability & Application Bootstrap
 *
 * 通过正式管理 API 幂等安装/更新/发布系统内置资产（System Assets）：
 * - 模型配置（DeepSeek，密钥仅通过环境变量引用）
 * - 真实 SKILL.md 技能（assets/native/skills）
 * - 系统内置 Agents（主 Agent / 数据分析 / 研究 / 文档）
 * - 系统内置 Workflows（多 Agent 真实业务编排）
 * - 系统内置 Applications（企业数据分析 / 深度研究 / 智能文档处理）
 *
 * 系统资产与用户资产（User Assets）、测试 Fixture（tests/fixtures）严格分离：
 * 本脚本只管理 assets/native 下声明的系统资产，不触碰用户资产与测试数据。
 *
 * 使用：pnpm bootstrap:native（可设置 STUDIO_API_BASE，默认 http://127.0.0.1:3100）
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const ASSETS_DIR = path.join(ROOT_DIR, 'assets', 'native');
const API_BASE = (process.env.STUDIO_API_BASE || 'http://127.0.0.1:3100').replace(/\/+$/, '');
const ADMIN_HEADERS = {
  'Content-Type': 'application/json',
  'x-dev-role': 'admin',
};

async function api(method, pathname, body) {
  const res = await fetch(`${API_BASE}${pathname}`, {
    method,
    headers: ADMIN_HEADERS,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const error = new Error(
      `${method} ${pathname} 失败 HTTP ${res.status}: ${typeof data === 'string' ? data : JSON.stringify(data)}`,
    );
    error.status = res.status;
    throw error;
  }
  return data;
}

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, 'utf8'));
}

function sameArray(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return a.every((item, index) => item === b[index]);
}

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
    .join(',')}}`;
}

function sameJson(a, b) {
  // Postgres jsonb 不保留对象键顺序，使用稳定序列化比较语义一致性
  return stableStringify(a ?? null) === stableStringify(b ?? null);
}

async function ensureModel(summary) {
  const desired = await readJson(path.join(ASSETS_DIR, 'model.json'));
  const providerDesired = {
    name: desired.providerName ?? 'DeepSeek',
    protocol: desired.protocol ?? 'deepseek',
    baseUrl: desired.baseUrl,
    logo: desired.logo ?? '',
    apiKeyEnvRef: desired.apiKeyEnvRef ?? '',
    enabled: true,
    assetKind: 'system',
  };
  const { providers = [] } = await api('GET', '/api/models/providers');
  const existingProvider = providers.find((item) => item.id === desired.providerId);
  if (!existingProvider) {
    await api('POST', '/api/models/providers', {
      id: desired.providerId,
      ...providerDesired,
    });
    summary.models.push({ id: desired.providerId, action: 'created-provider' });
  } else {
    if (existingProvider.assetKind && existingProvider.assetKind !== 'system') {
      throw new Error(`模型供应商 ${desired.providerId} 已作为用户资产存在，无法覆盖为系统资产`);
    }
    const providerChanged =
      existingProvider.name !== providerDesired.name ||
      existingProvider.protocol !== providerDesired.protocol ||
      existingProvider.baseUrl !== providerDesired.baseUrl ||
      (existingProvider.logo ?? '') !== providerDesired.logo ||
      existingProvider.apiKeyEnvRef !== providerDesired.apiKeyEnvRef ||
      Boolean(existingProvider.enabled) !== Boolean(providerDesired.enabled);
    if (providerChanged) {
      await api('PATCH', `/api/models/providers/${encodeURIComponent(desired.providerId)}`, {
        name: providerDesired.name,
        protocol: providerDesired.protocol,
        baseUrl: providerDesired.baseUrl,
        logo: providerDesired.logo,
        apiKeyEnvRef: providerDesired.apiKeyEnvRef,
        enabled: providerDesired.enabled,
      });
    }
  }

  const providerId = desired.providerId;
  const { models = [] } = await api('GET', '/api/models?includeDisabled=true');
  const existing = models.find((item) => item.id === desired.id);
  const modelPayload = {
    providerId,
    modelId: desired.model,
    name: desired.name,
    brand: desired.brand ?? 'deepseek',
    contextWindow: desired.contextWindow ?? 65536,
    capabilities: desired.capabilities ?? {
      vision: false,
      tools: true,
      reasoning: false,
      structuredOutput: true,
    },
    defaultParams: {
      temperature: desired.temperature,
    },
    enabled: true,
    isDefault: Boolean(desired.isDefault),
  };
  if (!existing) {
    await api('POST', '/api/models', {
      id: desired.id,
      ...modelPayload,
      assetKind: 'system',
    });
    summary.models.push({ id: desired.id, action: 'created' });
    return;
  }
  if (existing.assetKind && existing.assetKind !== 'system') {
    throw new Error(`模型 ${desired.id} 已作为用户资产存在，无法覆盖为系统资产`);
  }
  const changed =
    existing.name !== modelPayload.name ||
    existing.providerId !== providerId ||
    existing.modelId !== modelPayload.modelId ||
    existing.defaultParams?.temperature !== desired.temperature ||
    Boolean(existing.isDefault) !== Boolean(desired.isDefault);
  if (changed) {
    await api('PATCH', `/api/models/${encodeURIComponent(desired.id)}`, {
      modelId: modelPayload.modelId,
      name: modelPayload.name,
      brand: modelPayload.brand,
      contextWindow: modelPayload.contextWindow,
      capabilities: modelPayload.capabilities,
      defaultParams: modelPayload.defaultParams,
      enabled: true,
      isDefault: modelPayload.isDefault,
    });
    summary.models.push({ id: desired.id, action: 'updated' });
  } else {
    summary.models.push({ id: desired.id, action: 'unchanged' });
  }
}

async function loadSkillDefinitions() {
  const skillsRoot = path.join(ASSETS_DIR, 'skills');
  const entries = await fs.readdir(skillsRoot, { withFileTypes: true });
  const skills = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(skillsRoot, entry.name);
    const meta = await readJson(path.join(dir, 'skill.json'));
    const content = (await fs.readFile(path.join(dir, 'SKILL.md'), 'utf8')).trim();
    if (!content) throw new Error(`Skill ${meta.id} 缺少 SKILL.md 内容`);
    skills.push({ ...meta, content });
  }
  return skills;
}

async function ensureSkills(summary) {
  const desiredSkills = await loadSkillDefinitions();
  const { skills: existingSkills = [] } = await api('GET', '/api/sandbox/skills');
  const existingById = new Map(existingSkills.map((skill) => [skill.id, skill]));
  for (const skill of desiredSkills) {
    const existing = existingById.get(skill.id);
    if (!existing) {
      await api('POST', '/api/sandbox/skills', { ...skill, assetKind: 'system' });
      summary.skills.push({ id: skill.id, action: 'created' });
      continue;
    }
    if (existing.assetKind !== undefined && existing.assetKind !== 'system') {
      throw new Error(`Skill ${skill.id} 已作为用户资产存在，无法覆盖为系统资产`);
    }
    const changed =
      existing.name !== skill.name ||
      existing.version !== skill.version ||
      existing.description !== skill.description ||
      existing.content !== skill.content;
    if (changed) {
      await api('PATCH', `/api/sandbox/skills/${encodeURIComponent(skill.id)}`, {
        name: skill.name,
        version: skill.version,
        description: skill.description,
        content: skill.content,
      });
      summary.skills.push({ id: skill.id, action: 'updated' });
    } else {
      summary.skills.push({ id: skill.id, action: 'unchanged' });
    }
  }
}

async function verifySystemConnectors(summary) {
  const required = ['conn_filesystem', 'conn_office_tools', 'conn_web_research'];
  const { connectors = [] } = await api('GET', '/api/sandbox/connectors');
  const byId = new Map(connectors.map((connector) => [connector.id, connector]));
  for (const id of required) {
    const connector = byId.get(id);
    if (!connector) {
      throw new Error(`缺少系统内置 Connector ${id}，请确认后端已重新构建并重启`);
    }
    if (connector.status !== 'connected') {
      throw new Error(`系统内置 Connector ${id} 当前未连接，请检查真实 MCP Server 运行状态`);
    }
    summary.connectors.push({
      id,
      status: connector.status,
      tools: connector.tools.map((tool) => tool.name),
    });
  }
}

async function ensureAgents(summary) {
  const agentsRoot = path.join(ASSETS_DIR, 'agents');
  const files = (await fs.readdir(agentsRoot)).filter((name) => name.endsWith('.json')).sort();
  const agentIds = [];
  for (const file of files) {
    const desired = await readJson(path.join(agentsRoot, file));
    agentIds.push(desired.id);
    let existing = null;
    try {
      const response = await api('GET', `/api/sandbox/agents/${encodeURIComponent(desired.id)}`);
      existing = response.agent ?? response;
    } catch (error) {
      if (error.status !== 404) throw error;
    }
    const payload = {
      name: desired.name,
      summary: desired.summary ?? '',
      description: desired.description ?? '',
      category: desired.category ?? '专业智能体',
      tags: desired.tags ?? [],
      modelConfigId: desired.modelConfigId,
      systemPrompt: desired.systemPrompt,
      skillIds: desired.skillIds ?? [],
      connectorIds: desired.connectorIds ?? [],
      allowedToolNames: desired.allowedToolNames ?? [],
      welcomeMessage: desired.welcomeMessage ?? '',
      suggestedPrompts: desired.suggestedPrompts ?? [],
    };
    if (!existing) {
      const created = await api('POST', '/api/sandbox/agents', {
        id: desired.id,
        ...payload,
        assetKind: 'system',
      });
      const createdId = created.agent?.id ?? desired.id;
      await api('POST', `/api/sandbox/agents/${encodeURIComponent(createdId)}/publish`, {
        note: 'Native 系统内置 Agent 安装',
      });
      summary.agents.push({ id: desired.id, action: 'created+published' });
      continue;
    }
    if (existing.assetKind && existing.assetKind !== 'system') {
      throw new Error(`Agent ${desired.id} 已作为用户资产存在，无法覆盖为系统资产`);
    }
    const changed =
      existing.name !== payload.name ||
      existing.summary !== payload.summary ||
      existing.description !== payload.description ||
      existing.category !== payload.category ||
      !sameArray(existing.tags ?? [], payload.tags) ||
      existing.modelConfigId !== payload.modelConfigId ||
      existing.systemPrompt !== payload.systemPrompt ||
      !sameArray(existing.skillIds ?? [], payload.skillIds) ||
      !sameArray(existing.connectorIds ?? [], payload.connectorIds) ||
      !sameArray(existing.allowedToolNames ?? [], payload.allowedToolNames) ||
      existing.welcomeMessage !== payload.welcomeMessage ||
      !sameArray(existing.suggestedPrompts ?? [], payload.suggestedPrompts);
    if (changed) {
      await api('PATCH', `/api/sandbox/agents/${encodeURIComponent(desired.id)}`, payload);
      await api('POST', `/api/sandbox/agents/${encodeURIComponent(desired.id)}/publish`, {
        note: 'Native 系统内置 Agent 更新',
      });
      summary.agents.push({ id: desired.id, action: 'updated+published' });
    } else if (
      existing.status !== 'published' ||
      !existing.enabled ||
      existing.hasUnpublishedChanges ||
      !existing.publishedVersion
    ) {
      await api('POST', `/api/sandbox/agents/${encodeURIComponent(desired.id)}/publish`, {
        note: 'Native 系统内置 Agent 发布',
      });
      summary.agents.push({ id: desired.id, action: 'published' });
    } else {
      summary.agents.push({ id: desired.id, action: 'unchanged' });
    }
  }
  return agentIds;
}

async function loadWorkflowDefinitions() {
  const workflowsRoot = path.join(ASSETS_DIR, 'workflows');
  const files = (await fs.readdir(workflowsRoot))
    .filter((name) => name.endsWith('.mjs') && !name.startsWith('_'))
    .sort();
  const workflows = [];
  for (const file of files) {
    const mod = await import(pathToFileURL(path.join(workflowsRoot, file)).href);
    const dsl = Object.values(mod).find(
      (value) => value && typeof value === 'object' && typeof value.workflowId === 'string',
    );
    if (!dsl) throw new Error(`工作流资产 ${file} 未导出 DSL`);
    workflows.push(dsl);
  }
  return workflows;
}

async function ensureWorkflows(summary) {
  const workflows = await loadWorkflowDefinitions();
  const versions = new Map();
  for (const dsl of workflows) {
    const workflowId = dsl.workflowId;
    let existing = null;
    try {
      existing = await api('GET', `/api/workflows/${encodeURIComponent(workflowId)}`);
    } catch (error) {
      if (error.status !== 404) throw error;
    }
    const publishedDsl = existing?.workflow?.publishedDsl ?? null;
    const changed = !existing || !sameJson(publishedDsl, dsl);
    if (!existing) {
      await api('POST', '/api/workflows', { dsl });
    } else if (changed) {
      await api('PUT', `/api/workflows/${encodeURIComponent(workflowId)}`, { dsl });
    }
    let versionId = existing?.workflow?.publishedVersionId ?? null;
    let publishedNow = false;
    if (!existing || changed || existing.workflow.status !== 'published' || !versionId) {
      const published = await api(
        'POST',
        `/api/workflows/${encodeURIComponent(workflowId)}/publish`,
      );
      versionId = published.versionId;
      publishedNow = true;
    }
    versions.set(workflowId, versionId);
    summary.workflows.push({
      id: workflowId,
      action: !existing
        ? 'created+published'
        : changed || publishedNow
          ? 'updated+published'
          : 'unchanged',
      versionId,
    });
  }
  return versions;
}

async function ensureApplications(summary, workflowVersions) {
  const appsRoot = path.join(ASSETS_DIR, 'applications');
  const files = (await fs.readdir(appsRoot)).filter((name) => name.endsWith('.json')).sort();
  for (const file of files) {
    const desired = await readJson(path.join(appsRoot, file));
    const versionId = workflowVersions.get(desired.workflowId);
    if (!versionId) {
      throw new Error(`应用 ${desired.id} 绑定的工作流 ${desired.workflowId} 尚未发布`);
    }
    let existing = null;
    try {
      existing = await api('GET', `/api/applications/${encodeURIComponent(desired.id)}`);
    } catch (error) {
      if (error.status !== 404) throw error;
    }
    const payload = {
      name: desired.name,
      summary: desired.summary ?? '',
      description: desired.description ?? '',
      icon: desired.icon ?? null,
      category: desired.category ?? '通用助手',
      tags: desired.tags ?? [],
      workflowId: desired.workflowId,
      publishedVersionId: versionId,
      mainAgentId: desired.mainAgentId ?? null,
      mainAgentPrompt: desired.mainAgentPrompt ?? null,
      boundWorkflowIds: desired.boundWorkflowIds ?? [desired.workflowId],
      workflowToolConfigs: desired.workflowToolConfigs ?? {},
      welcomeMessage: desired.welcomeMessage ?? '',
      suggestedPrompts: desired.suggestedPrompts ?? [],
      visibility: desired.visibility ?? 'all',
      allowedRoles: desired.allowedRoles ?? [],
    };
    if (!existing) {
      await api('POST', '/api/applications', { id: desired.id, ...payload });
      await api('POST', `/api/applications/${encodeURIComponent(desired.id)}/publish`, {
        note: 'Native 系统内置应用发布',
      });
      summary.applications.push({ id: desired.id, action: 'created+published' });
      continue;
    }
    const changed =
      existing.name !== payload.name ||
      existing.summary !== payload.summary ||
      existing.description !== payload.description ||
      existing.icon !== payload.icon ||
      existing.category !== payload.category ||
      !sameArray(existing.tags ?? [], payload.tags) ||
      existing.workflowId !== payload.workflowId ||
      existing.publishedVersionId !== payload.publishedVersionId ||
      existing.mainAgentId !== payload.mainAgentId ||
      existing.mainAgentPrompt !== payload.mainAgentPrompt ||
      !sameArray(existing.boundWorkflowIds ?? [], payload.boundWorkflowIds) ||
      !sameJson(existing.workflowToolConfigs ?? {}, payload.workflowToolConfigs) ||
      existing.welcomeMessage !== payload.welcomeMessage ||
      !sameArray(existing.suggestedPrompts ?? [], payload.suggestedPrompts) ||
      existing.visibility !== payload.visibility ||
      !sameArray(existing.allowedRoles ?? [], payload.allowedRoles);
    if (changed) {
      await api('PATCH', `/api/applications/${encodeURIComponent(desired.id)}`, payload);
      await api('POST', `/api/applications/${encodeURIComponent(desired.id)}/publish`, {
        note: 'Native 系统内置应用更新',
      });
      summary.applications.push({ id: desired.id, action: 'updated+published' });
    } else if (existing.status !== 'published') {
      await api('POST', `/api/applications/${encodeURIComponent(desired.id)}/publish`, {
        note: 'Native 系统内置应用发布',
      });
      summary.applications.push({ id: desired.id, action: 'published' });
    } else {
      summary.applications.push({ id: desired.id, action: 'unchanged' });
    }
  }
}

async function main() {
  const summary = {
    apiBase: API_BASE,
    models: [],
    skills: [],
    connectors: [],
    agents: [],
    workflows: [],
    applications: [],
  };
  await ensureModel(summary);
  await ensureSkills(summary);
  await verifySystemConnectors(summary);
  await ensureAgents(summary);
  const workflowVersions = await ensureWorkflows(summary);
  await ensureApplications(summary, workflowVersions);
  console.log('[bootstrap:native] 系统内置资产安装完成');
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(`[bootstrap:native] 失败：${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
