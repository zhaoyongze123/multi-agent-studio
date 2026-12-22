import type { SandboxSkillDto, SaveSandboxSkillPayload } from '../api';
import { SANDBOX_SKILL_FORM_DEFAULTS, type SandboxSkillFormValues } from './schema';

/** DTO → 表单模型：新建使用默认值，编辑回填已有技能字段 */
export function toSandboxSkillFormValues(skill?: SandboxSkillDto | null): SandboxSkillFormValues {
  if (!skill) {
    return { ...SANDBOX_SKILL_FORM_DEFAULTS };
  }
  return {
    name: skill.name,
    version: skill.version,
    description: skill.description,
    content: skill.content,
  };
}

/** 表单模型 → 保存请求：字段去首尾空白，版本号为空时回退 v1 */
export function toSaveSandboxSkillPayload(values: SandboxSkillFormValues): SaveSandboxSkillPayload {
  return {
    name: values.name.trim(),
    version: values.version.trim() || 'v1',
    description: values.description.trim(),
    content: values.content.trim(),
  };
}
