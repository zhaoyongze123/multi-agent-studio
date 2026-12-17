import { Badge } from '../components/ui/badge.tsx';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card.tsx';

export function SettingsPage() {
  return (
    <div className="flex-1 overflow-auto p-6">
      <div className="mx-auto max-w-4xl space-y-4">
        <h1 className="text-lg font-semibold">系统设置与平台集成</h1>

        <Card>
          <CardHeader>
            <CardTitle>运行底座状态</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span>编排执行引擎</span>
              <Badge variant="info">DBOS Transact + PostgreSQL</Badge>
            </div>
            <div className="flex items-center justify-between">
              <span>A2A 测试服务适配器</span>
              <Badge variant="success">已连接</Badge>
            </div>
            <div className="flex items-center justify-between">
              <span>Workbench 正式 Agent 适配器</span>
              <Badge variant="warning">待平台开放指定 Agent 与后台委托接口</Badge>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
