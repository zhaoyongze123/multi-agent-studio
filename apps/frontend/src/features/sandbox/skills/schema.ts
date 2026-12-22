export interface SandboxSkillFormValues {
  name: string;
  version: string;
  description: string;
  content: string;
}

export const SANDBOX_SKILL_FORM_DEFAULTS: SandboxSkillFormValues = {
  name: '',
  version: 'v1',
  description: '',
  content: '',
};

/** 必填项校验：与表单提交按钮禁用条件保持一致 */
export function isSandboxSkillFormSubmittable(values: SandboxSkillFormValues): boolean {
  return Boolean(values.name.trim() && values.content.trim());
}
