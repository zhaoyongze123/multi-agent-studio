import { useState } from 'react';
import { RefreshCw, Server, ShieldCheck } from 'lucide-react';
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
 * 系统设置页面入口：仅负责分区切换与刷新动作，
 * 各分区内容由 components 拆分承担，只展示真实连接状态与运行信息。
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
        {activeSection === 'connectivity' && <ConnectivitySection statusQuery={statusQuery} />}
        {activeSection === 'runtime' && <RuntimeSection statusQuery={statusQuery} />}
      </SettingsLayout>
    </ContentLayout>
  );
}
