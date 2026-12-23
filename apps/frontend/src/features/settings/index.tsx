import { useState } from 'react';
import { RefreshCw, Server, ShieldCheck } from 'lucide-react';
import { ContentSection } from '@/applications/admin/upstream/features/settings/components/content-section';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { SettingsLayout } from '@/components/patterns/SettingsLayout';
import { Button } from '@/components/ui/button';
import { ConnectivitySection } from './components/ConnectivitySection';
import { RuntimeSection } from './components/RuntimeSection';
import { useSystemStatusQuery } from './queries';

const SECTIONS = [
  { id: 'connectivity', label: '平台连通性', icon: <Server className="h-3.5 w-3.5" /> },
  { id: 'runtime', label: 'Provider 与运行信息', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
];

/**
 * 系统设置页面入口：复用上游 shadcn-admin ContentSection + SettingsLayout 分栏，
 * 仅展示真实连接状态与运行信息。
 */
export function SettingsPage() {
  const [activeSection, setActiveSection] = useState('connectivity');
  const statusQuery = useSystemStatusQuery();

  return (
    <ContentLayout
      title="系统设置与平台集成"
      maxWidth="6xl"
      actions={
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void statusQuery.refetch()}
          disabled={statusQuery.isFetching}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${statusQuery.isFetching ? 'animate-spin' : ''}`} />
          刷新检测
        </Button>
      }
    >
      <SettingsLayout
        sections={SECTIONS}
        activeSection={activeSection}
        onSelectSection={setActiveSection}
      >
        {activeSection === 'connectivity' && (
          <ContentSection title="平台连通性" desc="检查数据库、执行引擎与外部连接器实时状态">
            <ConnectivitySection statusQuery={statusQuery} />
          </ContentSection>
        )}
        {activeSection === 'runtime' && (
          <ContentSection title="Provider 与运行信息" desc="查看当前激活的运行模式与服务能力边界">
            <RuntimeSection statusQuery={statusQuery} />
          </ContentSection>
        )}
      </SettingsLayout>
    </ContentLayout>
  );
}
