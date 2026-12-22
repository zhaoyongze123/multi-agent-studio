import { AvatarPicker } from '@/components/composite/AvatarPicker';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useSandboxAgents } from './SandboxAgentsProvider';

/** 基础信息 Tab：头像、名称/ID、分类标签与能力描述 */
export function AgentBasicTab() {
  const { values, setField, editing } = useSandboxAgents();

  return (
    <>
      <AvatarPicker
        value={values.avatar}
        name={values.name || 'Agent'}
        fallbackIcon="sparkles"
        fallbackTone="blue"
        onChange={(avatar) => setField('avatar', avatar)}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="sb-agent-name" className="font-medium">
            Agent 名称
          </label>
          <Input
            id="sb-agent-name"
            data-testid="sandbox-agent-name-input"
            value={values.name}
            onChange={(e) => setField('name', e.target.value)}
            placeholder="例如：风控专项核查 Agent"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="sb-agent-id" className="font-medium">
            Agent ID（创建后锁定）
          </label>
          <Input
            id="sb-agent-id"
            data-testid="sandbox-agent-id-input"
            value={values.agentId}
            disabled={Boolean(editing)}
            onChange={(e) => setField('agentId', e.target.value)}
            placeholder="留空自动生成，如 risk-audit-agent"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="sb-agent-category" className="font-medium">
            业务分类
          </label>
          <Input
            id="sb-agent-category"
            value={values.category}
            onChange={(e) => setField('category', e.target.value)}
            placeholder="例如：数据计算 / 核验稽核 / 审批流程"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="sb-agent-tags" className="font-medium">
            标签（逗号分隔）
          </label>
          <Input
            id="sb-agent-tags"
            value={values.tagsText}
            onChange={(e) => setField('tagsText', e.target.value)}
            placeholder="例如：出库核算, 差异率, 自动化"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="sb-agent-summary" className="font-medium">
          一句话简介（展示于目录与选择器）
        </label>
        <Input
          id="sb-agent-summary"
          value={values.summary}
          onChange={(e) => setField('summary', e.target.value)}
          placeholder="简明说明该 Agent 的专业能力定位"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="sb-agent-desc" className="font-medium">
          详细能力描述
        </label>
        <Textarea
          id="sb-agent-desc"
          data-testid="sandbox-agent-desc-input"
          rows={3}
          value={values.description}
          onChange={(e) => setField('description', e.target.value)}
          placeholder="说明该 Agent 擅长的业务领域、输入输出契约与协作边界"
        />
      </div>
    </>
  );
}
