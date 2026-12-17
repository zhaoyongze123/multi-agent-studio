import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bot, Search } from 'lucide-react';
import { Badge } from '../components/ui/badge.tsx';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { EmptyState } from '../components/ui/empty-state.tsx';
import { Input } from '../components/ui/input.tsx';
import { studioApi } from '../lib/api.ts';

export function AgentsPage() {
  const [keyword, setKeyword] = useState('');
  const agentsQuery = useQuery({ queryKey: ['agents'], queryFn: studioApi.listAgents });

  const filtered = (agentsQuery.data?.agents ?? []).filter((ag) => {
    const q = keyword.trim().toLowerCase();
    if (!q) return true;
    return (
      ag.name.toLowerCase().includes(q) ||
      ag.agentId.toLowerCase().includes(q) ||
      ag.description.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex-1 overflow-auto p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold">Agent 资源库</h1>
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索 Agent 名称或能力..."
              className="pl-8"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState icon={<Bot className="h-6 w-6" />} title="未找到匹配的 Agent" />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {filtered.map((ag) => (
              <Card key={ag.agentId} data-testid={`agent-card-${ag.agentId}`}>
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">
                    <span>{ag.name}</span>
                    <Badge variant="success">{ag.source}</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="font-mono text-[11px] text-[var(--muted-foreground)]">
                    {ag.agentId}
                  </div>
                  <p className="text-[var(--muted-foreground)]">{ag.description}</p>
                  <div className="flex flex-wrap gap-1">
                    {(ag.capabilities ?? []).map((cap) => (
                      <Badge key={cap}>{cap}</Badge>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
