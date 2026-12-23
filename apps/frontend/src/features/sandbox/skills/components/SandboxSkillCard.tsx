import { Eye, FileText, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { SandboxSkillDto } from '../api';
import { getAssetKindLabel, isSystemAsset } from '../../asset-kind';

interface SandboxSkillCardProps {
  skill: SandboxSkillDto;
  onPreview: (skill: SandboxSkillDto) => void;
  onEdit: (skill: SandboxSkillDto) => void;
  onDelete: (skill: SandboxSkillDto) => void;
}

/** Skill 轻量资源卡片（L1）：仅展示名称、来源标识与一行简介，点击进详情抽屉（L2） */
export function SandboxSkillCard({ skill, onPreview, onEdit, onDelete }: SandboxSkillCardProps) {
  const systemAsset = isSystemAsset(skill);
  return (
    <Card
      data-testid={`sandbox-skill-card-${skill.id}`}
      className="flex cursor-pointer flex-col transition-shadow hover:shadow-sm"
      onClick={() => onPreview(skill)}
    >
      <CardHeader className="pb-2">
        <CardTitle className="flex items-start justify-between gap-2 text-sm">
          <div className="flex min-w-0 items-center gap-2">
            <FileText className="h-4 w-4 shrink-0 text-[var(--primary)]" />
            <span className="truncate font-semibold">{skill.name}</span>
          </div>
          <div
            className="flex shrink-0 items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            {systemAsset && <Badge variant="info">{getAssetKindLabel(skill.assetKind)}</Badge>}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label={`操作菜单：${skill.name}`}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-36">
                <DropdownMenuItem onClick={() => onPreview(skill)}>
                  <Eye className="mr-2 h-3.5 w-3.5" />
                  查看详情
                </DropdownMenuItem>
                {!systemAsset && (
                  <>
                    <DropdownMenuItem onClick={() => onEdit(skill)}>
                      <Pencil className="mr-2 h-3.5 w-3.5" />
                      编辑
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => onDelete(skill)}
                      className="text-[var(--destructive)] focus:text-[var(--destructive)]"
                    >
                      <Trash2 className="mr-2 h-3.5 w-3.5" />
                      删除
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0 text-xs">
        <p className="line-clamp-1 text-[var(--muted-foreground)]">
          {skill.description || '无补充说明'}
        </p>
      </CardContent>
    </Card>
  );
}
