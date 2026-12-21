import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import { ConfirmDialog } from '@/components/composite/ConfirmDialog';
import { EmptyState } from '@/components/composite/EmptyState';
import { ErrorState } from '@/components/composite/ErrorState';
import { FormDialog } from '@/components/composite/FormDialog';
import { FormDrawer } from '@/components/composite/FormDrawer';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { sandboxApi, type SandboxSkillDto } from './api';

export function SandboxSkillsPage() {
  const queryClient = useQueryClient();
  const skillsQuery = useQuery({
    queryKey: ['sandbox', 'skills'],
    queryFn: sandboxApi.listSkills,
  });

  const [previewSkill, setPreviewSkill] = useState<SandboxSkillDto | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<SandboxSkillDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SandboxSkillDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [name, setName] = useState('');
  const [version, setVersion] = useState('v1');
  const [description, setDescription] = useState('');
  const [content, setContent] = useState('');

  function openCreate() {
    setEditing(null);
    setName('');
    setVersion('v1');
    setDescription('');
    setContent('### 执行规范\n\n1. 先调用授权业务工具核查真实数据，禁止臆测。\n2. 结论需包含明确指标、异常定位和可执行建议。');
    setDialogOpen(true);
  }

  function openEdit(skill: SandboxSkillDto) {
    setEditing(skill);
    setName(skill.name);
    setVersion(skill.version);
    setDescription(skill.description);
    setContent(skill.content);
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!name.trim() || !content.trim()) {
      toast.error('请填写 Skill 名称与 Markdown 技能内容');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        version: version.trim() || 'v1',
        description: description.trim(),
        content: content.trim(),
      };
      if (editing) {
        await sandboxApi.updateSkill(editing.id, payload);
        toast.success(`已更新 Skill「${payload.name}」`);
      } else {
        await sandboxApi.createSkill(payload);
        toast.success(`已创建 Skill「${payload.name}」`);
      }
      setDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['sandbox', 'skills'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存 Skill 失败');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await sandboxApi.deleteSkill(deleteTarget.id);
      toast.success(`已删除 Skill「${deleteTarget.name}」`);
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['sandbox', 'skills'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除失败（可能正被 Agent 绑定）');
    } finally {
      setDeleting(false);
    }
  }

  const skills = skillsQuery.data?.skills ?? [];

  return (
    <ContentLayout
      title="Skills 技能库"
      badge={<Badge variant="info">Agent Sandbox</Badge>}
      actions={
        <Button
          type="button"
          size="sm"
          data-testid="sandbox-create-skill-btn"
          onClick={openCreate}
          className="gap-1.5"
        >
          <Plus className="h-4 w-4" />
          新建 Skill
        </Button>
      }
    >
      {skillsQuery.isError && (
        <ErrorState error={skillsQuery.error} onRetry={() => void skillsQuery.refetch()} />
      )}

      {skillsQuery.isLoading ? (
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
            <Card key={skill.id} data-testid={`sandbox-skill-card-${skill.id}`}>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-start justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                      <span className="truncate">{skill.name}</span>
                      <Badge variant="primary">{skill.version}</Badge>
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
                      onClick={() => setPreviewSkill(skill)}
                    >
                      查看
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => openEdit(skill)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs text-[var(--destructive)] hover:text-[var(--destructive)]"
                      onClick={() => setDeleteTarget(skill)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                <p className="text-[var(--muted-foreground)]">
                  {skill.description || '无补充说明'}
                </p>
                <div className="max-h-28 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--muted)]/20 p-2.5 font-mono text-[11px] leading-relaxed text-[var(--muted-foreground)]">
                  <div className="whitespace-pre-wrap">{skill.content}</div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <FormDrawer
        open={Boolean(previewSkill)}
        onOpenChange={(open) => {
          if (!open) setPreviewSkill(null);
        }}
        title={previewSkill?.name ?? ''}
        subtitle={previewSkill ? `${previewSkill.id} · ${previewSkill.version}` : undefined}
      >
        {previewSkill && (
          <div className="space-y-4">
            <p className="text-xs text-[var(--muted-foreground)]">{previewSkill.description}</p>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
              <MarkdownContent content={previewSkill.content} />
            </div>
          </div>
        )}
      </FormDrawer>

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        size="lg"
        title={editing ? '编辑 Skill' : '新建 Skill'}
        description="支持标准 Markdown。Agent 绑定该 Skill 后，运行期将把完整技能正文拼装进推理上下文快照。"
        submitLabel={editing ? '保存修改' : '创建 Skill'}
        submitting={saving}
        submitDisabled={!name.trim() || !content.trim()}
        submitTestId="sandbox-save-skill-btn"
        onSubmit={() => void handleSave()}
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-1.5">
              <label htmlFor="sb-skill-name" className="font-medium">
                Skill 名称
              </label>
              <Input
                id="sb-skill-name"
                data-testid="sandbox-skill-name-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：出库数据核验与报告规范"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sb-skill-version" className="font-medium">
                版本号
              </label>
              <Input
                id="sb-skill-version"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="v1"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sb-skill-desc" className="font-medium">
              用途说明
            </label>
            <Input
              id="sb-skill-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="简述该技能适用的业务边界或规则重点"
            />
          </div>

          <Tabs defaultValue="edit" className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-medium">技能正文（Markdown）</span>
              <TabsList className="h-7">
                <TabsTrigger value="edit" className="px-2.5 text-xs">
                  编辑
                </TabsTrigger>
                <TabsTrigger value="preview" className="px-2.5 text-xs">
                  实时预览
                </TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="edit">
              <Textarea
                data-testid="sandbox-skill-content-input"
                rows={10}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className="font-mono text-xs"
                placeholder="编写将注入 Agent 推理上下文的 Markdown 规则..."
              />
            </TabsContent>
            <TabsContent value="preview">
              <div className="max-h-72 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
                <MarkdownContent content={content || '_暂无内容_'} />
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </FormDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="删除 Skill"
        description={
          deleteTarget
            ? `确定删除技能「${deleteTarget.name}」吗？若仍有 Agent 绑定此 Skill，服务端将阻止删除。`
            : ''
        }
        confirmLabel="确认删除"
        loading={deleting}
        onConfirm={handleDelete}
      />
    </ContentLayout>
  );
}
