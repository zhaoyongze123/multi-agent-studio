import { BookOpen } from 'lucide-react';
import { EmptyState } from '@/components/composite/EmptyState';
import { ErrorState } from '@/components/composite/ErrorState';
import { Skeleton } from '@/components/ui/skeleton';
import type { SandboxSkillDto } from '../api';
import { SandboxSkillCard } from './SandboxSkillCard';

interface SandboxSkillsListProps {
  skills: SandboxSkillDto[];
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
  onPreview: (skill: SandboxSkillDto) => void;
  onEdit: (skill: SandboxSkillDto) => void;
  onDelete: (skill: SandboxSkillDto) => void;
}

export function SandboxSkillsList({
  skills,
  isLoading,
  error,
  onRetry,
  onPreview,
  onEdit,
  onDelete,
}: SandboxSkillsListProps) {
  return (
    <>
      {error && <ErrorState error={error} onRetry={onRetry} />}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      ) : skills.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-6 w-6" />}
          title="暂无 Skill 文档"
          description="创建轻量 Markdown 业务规范或输出模板，Agent 绑定后会自动加载至推理指令。"
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {skills.map((skill) => (
            <SandboxSkillCard
              key={skill.id}
              skill={skill}
              onPreview={onPreview}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}
    </>
  );
}
