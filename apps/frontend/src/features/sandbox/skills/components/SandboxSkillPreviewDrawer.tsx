import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import { FormDrawer } from '@/components/composite/FormDrawer';
import type { SandboxSkillDto } from '../api';

interface SandboxSkillPreviewDrawerProps {
  skill: SandboxSkillDto | null;
  onClose: () => void;
}

export function SandboxSkillPreviewDrawer({ skill, onClose }: SandboxSkillPreviewDrawerProps) {
  return (
    <FormDrawer
      open={Boolean(skill)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={skill?.name ?? ''}
      subtitle={skill ? `${skill.id} · ${skill.version}` : undefined}
    >
      {skill && (
        <div className="space-y-4">
          <p className="text-xs text-[var(--muted-foreground)]">{skill.description}</p>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
            <MarkdownContent content={skill.content} />
          </div>
        </div>
      )}
    </FormDrawer>
  );
}
