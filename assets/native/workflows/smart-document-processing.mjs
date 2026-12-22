import {
  START_INPUTS,
  agentNode,
  coordinatorNode,
  endNode,
  outputField,
  startNode,
} from './_helpers.mjs';

/**
 * 系统内置工作流：智能文档处理助手
 * 主 Agent 需求拆解 → 数据分析 Agent（文档解析与结构化提取）→ 文档 Agent 生成处理报告
 */
export const SMART_DOCUMENT_PROCESSING_WORKFLOW = {
  schemaVersion: '1.0',
  workflowId: 'wf_smart_document_processing',
  meta: {
    name: '智能文档解析与交付流程',
    description:
      '面向 PDF/DOCX/TXT 等文档的真实多 Agent 协作流程：主 Agent 拆解任务，数据分析 Agent 调用真实文档解析工具提取章节/表格/风险，文档 Agent 生成 Markdown 与 Word 处理报告。',
    category: '文档处理',
    tags: ['文档解析', 'PDF', 'Word', 'Native 系统内置'],
  },
  inputs: START_INPUTS,
  outputs: [
    {
      key: 'extractionResult',
      type: 'object',
      source: { kind: 'ref', scope: 'node', sourceId: 'nd_document_analyst', path: ['output'] },
      presentation: { label: '文档解析结果', component: 'summary' },
    },
    {
      key: 'reportResult',
      type: 'object',
      source: { kind: 'ref', scope: 'node', sourceId: 'nd_report_writer', path: ['output'] },
      presentation: { label: '文档处理报告', component: 'summary' },
    },
  ],
  flowStateSchema: [],
  nodes: [
    startNode(),
    coordinatorNode(),
    agentNode({
      id: 'nd_document_analyst',
      label: '文档解析与结构化 Agent',
      agentId: 'agent_data_analyst',
      displayName: '数据分析 Agent',
      template:
        '文档处理目标：{{nd_coordinator.output.objective}}\n用户原始需求：{{start.requirement}}\n计划识别附件：{{nd_coordinator.output.fileNames}}\n请先调用 list_directory 查看 inputs/ 中的真实附件，对每个文件调用 parse_document 提取真实文本、章节与表格，识别关键条款、数据与风险点，并保留来源文件名。解析失败时如实说明。最终只输出 JSON：{"summary": string, "sections": array, "tables": array, "risks": array}。',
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
          token: 'nd_coordinator.output.fileNames',
          ref: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_coordinator',
            path: ['output', 'fileNames'],
          },
        },
      ],
      inputBindings: {
        requirement: { kind: 'ref', scope: 'start', path: ['requirement'] },
        plan: { kind: 'ref', scope: 'node', sourceId: 'nd_coordinator', path: ['output'] },
      },
      artifactBindings: [{ kind: 'ref', scope: 'start', path: ['attachments'] }],
      outputSchema: [
        outputField('summary', 'string', '文档内容摘要', '文档摘要', { importance: 'hero' }),
        outputField('sections', 'array', '文档章节结构列表', '章节结构'),
        outputField('tables', 'array', '文档表格数据列表', '表格数据'),
        outputField('risks', 'array', '风险与待关注事项', '风险要点'),
      ],
      sideEffectLevel: 'read_only',
    }),
    agentNode({
      id: 'nd_report_writer',
      label: '文档 Agent · 处理报告',
      agentId: 'agent_document_writer',
      displayName: '文档 Agent',
      template:
        '请基于真实文档解析结果生成正式处理报告。\n处理目标：{{nd_coordinator.output.objective}}\n解析摘要：{{nd_document_analyst.output.summary}}\n章节结构：{{nd_document_analyst.output.sections}}\n表格数据：{{nd_document_analyst.output.tables}}\n风险要点：{{nd_document_analyst.output.risks}}\n请调用 create_report_document 生成 filename="document-processing-report" 的 Markdown 与 Word 报告（包含处理摘要、文档结构、关键表格、风险提示与处理建议）；如确需补充图表，最多调用 create_chart 1 次。最终只输出 JSON：{"title": string, "summary": string, "reportFiles": string[], "chartFiles": string[]}。',
      refs: [
        {
          token: 'nd_coordinator.output.objective',
          ref: { kind: 'ref', scope: 'node', sourceId: 'nd_coordinator', path: ['output', 'objective'] },
        },
        {
          token: 'nd_document_analyst.output.summary',
          ref: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_document_analyst',
            path: ['output', 'summary'],
          },
        },
        {
          token: 'nd_document_analyst.output.sections',
          ref: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_document_analyst',
            path: ['output', 'sections'],
          },
        },
        {
          token: 'nd_document_analyst.output.tables',
          ref: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_document_analyst',
            path: ['output', 'tables'],
          },
        },
        {
          token: 'nd_document_analyst.output.risks',
          ref: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_document_analyst',
            path: ['output', 'risks'],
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
        extraction: {
          kind: 'ref',
          scope: 'node',
          sourceId: 'nd_document_analyst',
          path: ['output'],
        },
      },
      artifactBindings: [
        { kind: 'ref', scope: 'node', sourceId: 'nd_document_analyst', path: ['artifacts'] },
      ],
      outputSchema: [
        outputField('title', 'string', '报告标题', '报告标题'),
        outputField('summary', 'string', '报告摘要', '报告摘要', { importance: 'hero' }),
        outputField('reportFiles', 'array', '报告文件路径列表', '报告文件'),
        outputField('chartFiles', 'array', '图表文件路径列表', '图表文件'),
      ],
      sideEffectLevel: 'mutating',
    }),
    endNode({
      outputs: [
        {
          key: 'extraction',
          value: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_document_analyst',
            path: ['output'],
          },
        },
        {
          key: 'report',
          value: { kind: 'ref', scope: 'node', sourceId: 'nd_report_writer', path: ['output'] },
        },
      ],
      deliverArtifacts: [
        { kind: 'ref', scope: 'node', sourceId: 'nd_document_analyst', path: ['artifacts'] },
        { kind: 'ref', scope: 'node', sourceId: 'nd_report_writer', path: ['artifacts'] },
      ],
    }),
  ],
  edges: [
    { id: 'e1', source: 'nd_start', target: 'nd_coordinator' },
    { id: 'e2', source: 'nd_coordinator', target: 'nd_document_analyst' },
    { id: 'e3', source: 'nd_document_analyst', target: 'nd_report_writer' },
    { id: 'e4', source: 'nd_report_writer', target: 'nd_end' },
  ],
  layout: {
    nd_start: { x: 60, y: 200 },
    nd_coordinator: { x: 340, y: 200 },
    nd_document_analyst: { x: 660, y: 200 },
    nd_report_writer: { x: 980, y: 200 },
    nd_end: { x: 1300, y: 200 },
  },
};
