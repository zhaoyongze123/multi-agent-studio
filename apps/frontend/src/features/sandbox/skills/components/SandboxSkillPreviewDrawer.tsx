import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import { FormDrawer } from '@/components/composite/FormDrawer';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { SandboxSkillDto } from '../api';
import { getAssetKindLabel, isSystemAsset } from '../../asset-kind';

interface SandboxSkillPreviewDrawerProps {
  skill: SandboxSkillDto | null;
  onClose: () => void;
}

/** Skill 详情抽屉（L2）：通过 Tabs 分层展示 SKILL.md 内容与元信息 */
export function SandboxSkillPreviewDrawer({ skill, onClose }: SandboxSkillPreviewDrawerProps) {
  return (
    <FormDrawer
      open={Boolean(skill)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={skill?.name ?? ''}
      subtitle={skill ? `${skill.version} · ${getAssetKindLabel(skill.assetKind)}` : undefined}
    >
      {skill && (
        <Tabs defaultValue="content" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="content">SKILL.md</TabsTrigger>
            <TabsTrigger value="meta">元信息</TabsTrigger>
          </TabsList>

          <TabsContent value="content" className="mt-4 space-y-3">
            {skill.description && (
              <p className="text-xs text-[var(--muted-foreground)]">{skill.description}</p>
            )}
            <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
              <MarkdownContent content={skill.content} />
            </div>
          </TabsContent>

          <TabsContent value="meta" className="mt-4 space-y-2 rounded-lg border border-[var(--border)] p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--muted-foreground)]">内部标识</span>
              <span className="font-mono">{skill.id}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--muted-foreground)]">版本</span>
              <span className="font-mono">{skill.version}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--muted-foreground)]">资产来源</span>
              <span>{isSystemAsset(skill) ? '系统内置（只读）' : '用户自建'}</span>
            </div>
          </TabsContent>
        </Tabs>
      )}
    </FormDrawer>
  );
}
