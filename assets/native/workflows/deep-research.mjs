import {
  START_INPUTS,
  agentNode,
  coordinatorNode,
  endNode,
  outputField,
  startNode,
} from './_helpers.mjs';

/**
 * 系统内置工作流：深度研究助手
 * 主 Agent 需求拆解 → 研究 Agent 真实网页检索/抓取/交叉验证 → 文档 Agent 生成研究报告
 */
export const DEEP_RESEARCH_WORKFLOW = {
  schemaVersion: '1.0',
  workflowId: 'wf_deep_research',
  meta: {
    name: '深度研究与报告流程',
    description:
      '面向研究主题的真实多 Agent 协作流程：主 Agent 拆解研究任务，研究 Agent 调用真实网页检索与正文抓取工具并交叉验证，文档 Agent 生成 Markdown 与 Word 研究报告。',
    category: '深度研究',
    tags: ['深度研究', '网页检索', '报告生成', 'Native 系统内置'],
  },
  inputs: START_INPUTS,
  outputs: [
    {
      key: 'researchResult',
      type: 'object',
      source: { kind: 'ref', scope: 'node', sourceId: 'nd_research_analyst', path: ['output'] },
      presentation: { label: '研究发现', component: 'summary' },
    },
    {
      key: 'reportResult',
      type: 'object',
      source: { kind: 'ref', scope: 'node', sourceId: 'nd_report_writer', path: ['output'] },
      presentation: { label: '研究报告交付', component: 'summary' },
    },
  ],
  flowStateSchema: [],
  nodes: [
    startNode(),
    coordinatorNode(),
    agentNode({
      id: 'nd_research_analyst',
      label: '研究 Agent',
      agentId: 'agent_research_analyst',
      displayName: '研究 Agent',
      template:
        '研究目标：{{nd_coordinator.output.objective}}\n用户原始需求：{{start.requirement}}\n研究步骤：{{nd_coordinator.output.steps}}\n请调用 search_web 进行真实公开资料检索，选取高相关结果调用 fetch_url 阅读正文并做交叉验证；若 inputs/ 中有用户提供的参考资料，先用 list_directory 确认文件名再调用 parse_document 解析。每条发现必须保留来源标题与 URL，不得编造来源。最终只输出 JSON：{"summary": string, "keyFindings": array, "sources": array, "confidence": string}（sources 元素包含 title、url、evidence）。',
      refs: [
        {
          token: 'nd_coordinator.output.objective',
          ref: { kind: 'ref', scope: 'node', sourceId: 'nd_coordinator', path: ['output', 'objective'] },
        },
        {
          token: 'start.requirement',
          ref: { kind: 'ref', scope: 'start', path: ['requirement'] },
        },
        {
          token: 'nd_coordinator.output.steps',
          ref: { kind: 'ref', scope: 'node', sourceId: 'nd_coordinator', path: ['output', 'steps'] },
        },
      ],
      inputBindings: {
        requirement: { kind: 'ref', scope: 'start', path: ['requirement'] },
        plan: { kind: 'ref', scope: 'node', sourceId: 'nd_coordinator', path: ['output'] },
      },
      artifactBindings: [{ kind: 'ref', scope: 'start', path: ['attachments'] }],
      outputSchema: [
        outputField('summary', 'string', '研究发现摘要', '研究摘要', { importance: 'hero' }),
        outputField('keyFindings', 'array', '核心发现列表', '核心发现'),
        outputField('sources', 'array', '引用来源列表（含标题、链接、证据）', '引用来源'),
        outputField('confidence', 'string', '研究结论置信度（high/medium/low）', '置信度'),
      ],
      sideEffectLevel: 'read_only',
      timeoutMs: 240_000,
    }),
    agentNode({
      id: 'nd_report_writer',
      label: '文档 Agent · 研究报告',
      agentId: 'agent_document_writer',
      displayName: '文档 Agent',
      template:
        '请基于真实研究发现撰写正式研究报告。\n研究目标：{{nd_coordinator.output.objective}}\n研究摘要：{{nd_research_analyst.output.summary}}\n核心发现：{{nd_research_analyst.output.keyFindings}}\n引用来源：{{nd_research_analyst.output.sources}}\n置信度：{{nd_research_analyst.output.confidence}}\n请调用 create_report_document 生成 filename="research-report" 的 Markdown 与 Word 研究报告（包含执行摘要、研究发现、来源与证据、局限性与建议）；如确需补充图表，最多调用 create_chart 1 次。最终只输出 JSON：{"title": string, "summary": string, "reportFiles": string[], "chartFiles": string[]}。',
      refs: [
        {
          token: 'nd_coordinator.output.objective',
          ref: { kind: 'ref', scope: 'node', sourceId: 'nd_coordinator', path: ['output', 'objective'] },
        },
        {
          token: 'nd_research_analyst.output.summary',
          ref: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_research_analyst',
            path: ['output', 'summary'],
          },
        },
        {
          token: 'nd_research_analyst.output.keyFindings',
          ref: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_research_analyst',
            path: ['output', 'keyFindings'],
          },
        },
        {
          token: 'nd_research_analyst.output.sources',
          ref: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_research_analyst',
            path: ['output', 'sources'],
          },
        },
        {
          token: 'nd_research_analyst.output.confidence',
          ref: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_research_analyst',
            path: ['output', 'confidence'],
          },
        },
      ],
      inputBindings: {
        objective: {
          kind: 'ref',
          scope: 'node',
          sourceId: 'nd_coordinator',
          path: ['output', 'objective'],
        },
        research: {
          kind: 'ref',
          scope: 'node',
          sourceId: 'nd_research_analyst',
          path: ['output'],
        },
      },
      artifactBindings: [
        { kind: 'ref', scope: 'node', sourceId: 'nd_research_analyst', path: ['artifacts'] },
      ],
      outputSchema: [
        outputField('title', 'string', '报告标题', '报告标题'),
        outputField('summary', 'string', '报告摘要', '报告摘要', { importance: 'hero' }),
        outputField('reportFiles', 'array', '报告文件路径列表', '报告文件'),
        outputField('chartFiles', 'array', '图表文件路径列表', '图表文件'),
      ],
      sideEffectLevel: 'mutating',
      timeoutMs: 180_000,
    }),
    endNode({
      outputs: [
        {
          key: 'research',
          value: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_research_analyst',
            path: ['output'],
          },
        },
        {
          key: 'report',
          value: { kind: 'ref', scope: 'node', sourceId: 'nd_report_writer', path: ['output'] },
        },
      ],
      deliverArtifacts: [
        { kind: 'ref', scope: 'node', sourceId: 'nd_research_analyst', path: ['artifacts'] },
        { kind: 'ref', scope: 'node', sourceId: 'nd_report_writer', path: ['artifacts'] },
      ],
    }),
  ],
  edges: [
    { id: 'e1', source: 'nd_start', target: 'nd_coordinator' },
    { id: 'e2', source: 'nd_coordinator', target: 'nd_research_analyst' },
    { id: 'e3', source: 'nd_research_analyst', target: 'nd_report_writer' },
    { id: 'e4', source: 'nd_report_writer', target: 'nd_end' },
  ],
  layout: {
    nd_start: { x: 60, y: 200 },
    nd_coordinator: { x: 340, y: 200 },
    nd_research_analyst: { x: 660, y: 200 },
    nd_report_writer: { x: 980, y: 200 },
    nd_end: { x: 1300, y: 200 },
  },
};
