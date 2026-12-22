import { FileText, Pencil, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { SandboxSkillDto } from '../api';
import { getAssetKindLabel, isSystemAsset } from '../../asset-kind';

interface SandboxSkillCardProps {
  skill: SandboxSkillDto;
  onPreview: (skill: SandboxSkillDto) => void;
  onEdit: (skill: SandboxSkillDto) => void;
  onDelete: (skill: SandboxSkillDto) => void;
}

export function SandboxSkillCard({ skill, onPreview, onEdit, onDelete }: SandboxSkillCardProps) {
  const systemAsset = isSystemAsset(skill);
  const readonlyHint = systemAsset ? '系统内置资产在管理端只读' : undefined;
  return (
    <Card data-testid={`sandbox-skill-card-${skill.id}`}>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-start justify-between gap-2 text-sm">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 shrink-0 text-[var(--primary)]" />
              <span className="truncate">{skill.name}</span>
              <Badge variant="primary">{skill.version}</Badge>
              {systemAsset && <Badge variant="info">{getAssetKindLabel(skill.assetKind)}</Badge>}
            </div>
            <div className="mt-1 font-mono text-[11px] font-normal text-[var(--muted-foreground)]">
              {skill.id}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => onPreview(skill)}
            >
              查看
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={systemAsset}
              title={readonlyHint}
              onClick={() => onEdit(skill)}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-[var(--destructive)] hover:text-[var(--destructive)]"
              disabled={systemAsset}
              title={readonlyHint}
              onClick={() => onDelete(skill)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2.5 text-xs">
        <p className="text-[var(--muted-foreground)]">{skill.description || '无补充说明'}</p>
        <div className="max-h-28 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--muted)]/20 p-2.5 font-mono text-[11px] leading-relaxed text-[var(--muted-foreground)]">
          <div className="whitespace-pre-wrap">{skill.content}</div>
        </div>
      </CardContent>
    </Card>
  );
}
