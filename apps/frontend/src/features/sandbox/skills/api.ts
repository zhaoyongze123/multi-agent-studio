import { sandboxApi, type SandboxSkillDto, type SaveSandboxSkillPayload } from '../api';

export type { SandboxSkillDto, SaveSandboxSkillPayload };

/** Skill 技能库资源接口薄封装：统一复用 sandboxApi，不新增第二套请求客户端 */
export const sandboxSkillsApi = {
  list: (): Promise<{ skills: SandboxSkillDto[] }> => sandboxApi.listSkills(),
  create: (payload: SaveSandboxSkillPayload) => sandboxApi.createSkill(payload),
  update: (id: string, payload: Partial<SaveSandboxSkillPayload>) =>
    sandboxApi.updateSkill(id, payload),
  remove: (id: string) => sandboxApi.deleteSkill(id),
};
