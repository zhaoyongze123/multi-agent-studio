import {
  START_INPUTS,
  agentNode,
  coordinatorNode,
  endNode,
  outputField,
  startNode,
} from './_helpers.mjs';

/**
 * 系统内置工作流：企业数据分析与报告生成
 * 主 Agent 需求拆解 → 数据分析 Agent 真实统计计算/可视化 → 文档 Agent 生成 Markdown/Word 报告
 */
export const ENTERPRISE_DATA_ANALYSIS_WORKFLOW = {
  schemaVersion: '1.0',
  workflowId: 'wf_enterprise_data_analysis',
  meta: {
    name: '企业数据分析与报告流程',
    description:
      '面向企业业务数据的真实多 Agent 协作流程：主 Agent 拆解需求，数据分析 Agent 调用真实表格/文档工具完成统计与可视化，文档 Agent 生成 Markdown 与 Word 报告。',
    category: '数据分析',
    tags: ['数据分析', 'Excel', '报告生成', 'Native 系统内置'],
  },
  inputs: START_INPUTS,
  outputs: [
    {
      key: 'analysisResult',
      type: 'object',
      source: { kind: 'ref', scope: 'node', sourceId: 'nd_data_analyst', path: ['output'] },
      presentation: { label: '数据分析结果', component: 'summary' },
    },
    {
      key: 'reportResult',
      type: 'object',
      source: { kind: 'ref', scope: 'node', sourceId: 'nd_report_writer', path: ['output'] },
      presentation: { label: '报告交付结果', component: 'summary' },
    },
  ],
  flowStateSchema: [],
  nodes: [
    startNode(),
    coordinatorNode(),
    agentNode({
      id: 'nd_data_analyst',
      label: '数据分析 Agent',
      agentId: 'agent_data_analyst',
      displayName: '数据分析 Agent',
      template:
        '任务目标：{{nd_coordinator.output.objective}}\n用户原始需求：{{start.requirement}}\n计划步骤：{{nd_coordinator.output.steps}}\n工作区 inputs/ 中包含用户上传的真实数据文件（计划识别文件名：{{nd_coordinator.output.fileNames}}）。请先调用 list_directory 查看 inputs/，对 Excel/CSV 文件调用 analyze_spreadsheet 获取真实统计结果，必要时调用 parse_document 辅助理解字段；如需图表可调用 create_chart 将真实数据渲染为 PNG 写入 outputs/。禁止编造数据。最终只输出 JSON：{"summary": string, "keyMetrics": array, "findings": array, "recommendations": array}。',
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
        outputField('summary', 'string', '数据分析摘要', '分析摘要', { importance: 'hero' }),
        outputField('keyMetrics', 'array', '关键指标列表', '关键指标'),
        outputField('findings', 'array', '主要发现列表', '主要发现'),
        outputField('recommendations', 'array', '建议列表', '业务建议'),
      ],
      sideEffectLevel: 'read_only',
    }),
    agentNode({
      id: 'nd_report_writer',
      label: '文档 Agent · 报告生成',
      agentId: 'agent_document_writer',
      displayName: '文档 Agent',
      template:
        '请基于真实分析结果生成正式交付报告。\n任务目标：{{nd_coordinator.output.objective}}\n分析摘要：{{nd_data_analyst.output.summary}}\n关键指标：{{nd_data_analyst.output.keyMetrics}}\n主要发现：{{nd_data_analyst.output.findings}}\n业务建议：{{nd_data_analyst.output.recommendations}}\n请调用 create_report_document 生成 filename="data-analysis-report" 的 Markdown 与 Word 报告（包含执行摘要、关键指标、分析发现、业务建议与附录）；inputs/ 中已有上游生成的图表 PNG，可直接复用，无需重复绘图。最终只输出 JSON：{"title": string, "summary": string, "reportFiles": string[], "chartFiles": string[]}。',
      refs: [
        {
          token: 'nd_coordinator.output.objective',
          ref: { kind: 'ref', scope: 'node', sourceId: 'nd_coordinator', path: ['output', 'objective'] },
        },
        {
          token: 'nd_data_analyst.output.summary',
          ref: { kind: 'ref', scope: 'node', sourceId: 'nd_data_analyst', path: ['output', 'summary'] },
        },
        {
          token: 'nd_data_analyst.output.keyMetrics',
          ref: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_data_analyst',
            path: ['output', 'keyMetrics'],
          },
        },
        {
          token: 'nd_data_analyst.output.findings',
          ref: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_data_analyst',
            path: ['output', 'findings'],
          },
        },
        {
          token: 'nd_data_analyst.output.recommendations',
          ref: {
            kind: 'ref',
            scope: 'node',
            sourceId: 'nd_data_analyst',
            path: ['output', 'recommendations'],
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
        analysis: { kind: 'ref', scope: 'node', sourceId: 'nd_data_analyst', path: ['output'] },
      },
      artifactBindings: [
        { kind: 'ref', scope: 'node', sourceId: 'nd_data_analyst', path: ['artifacts'] },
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
          key: 'analysis',
          value: { kind: 'ref', scope: 'node', sourceId: 'nd_data_analyst', path: ['output'] },
        },
        {
          key: 'report',
          value: { kind: 'ref', scope: 'node', sourceId: 'nd_report_writer', path: ['output'] },
        },
      ],
      deliverArtifacts: [
        { kind: 'ref', scope: 'node', sourceId: 'nd_data_analyst', path: ['artifacts'] },
        { kind: 'ref', scope: 'node', sourceId: 'nd_report_writer', path: ['artifacts'] },
      ],
    }),
  ],
  edges: [
    { id: 'e1', source: 'nd_start', target: 'nd_coordinator' },
    { id: 'e2', source: 'nd_coordinator', target: 'nd_data_analyst' },
    { id: 'e3', source: 'nd_data_analyst', target: 'nd_report_writer' },
    { id: 'e4', source: 'nd_report_writer', target: 'nd_end' },
  ],
  layout: {
    nd_start: { x: 60, y: 200 },
    nd_coordinator: { x: 340, y: 200 },
    nd_data_analyst: { x: 660, y: 200 },
    nd_report_writer: { x: 980, y: 200 },
    nd_end: { x: 1300, y: 200 },
  },
};
