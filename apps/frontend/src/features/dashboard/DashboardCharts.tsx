import { Area, AreaChart, Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import type { DashboardSnapshot } from '@studio/contracts';

function formatDayTick(value: string): string {
  return value.length >= 10 ? value.slice(5) : value;
}

/** 执行趋势柱状图（复用 shadcn-admin 官方 Overview 图表结构，接入真实 30 天执行数据） */
export function ExecutionTrendChart({ data }: { data: DashboardSnapshot['trend'] }) {
  return (
    <ResponsiveContainer width="100%" height={350}>
      <BarChart data={data}>
        <XAxis
          dataKey="date"
          stroke="var(--muted-foreground)"
          fontSize={12}
          tickLine={false}
          axisLine={false}
          tickFormatter={formatDayTick}
          interval="preserveStartEnd"
        />
        <YAxis
          direction="ltr"
          stroke="var(--muted-foreground)"
          fontSize={12}
          tickLine={false}
          axisLine={false}
          allowDecimals={false}
        />
        <Bar
          dataKey="total"
          fill="var(--primary)"
          radius={[4, 4, 0, 0]}
          name="执行次数"
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** 执行与成功趋势面积图（复用官方 Analytics 图表结构） */
export function AnalyticsTrendChart({ data }: { data: DashboardSnapshot['trend'] }) {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <AreaChart data={data}>
        <XAxis
          dataKey="date"
          stroke="var(--muted-foreground)"
          fontSize={12}
          tickLine={false}
          axisLine={false}
          tickFormatter={formatDayTick}
          interval="preserveStartEnd"
        />
        <YAxis
          stroke="var(--muted-foreground)"
          fontSize={12}
          tickLine={false}
          axisLine={false}
          allowDecimals={false}
        />
        <Area
          type="monotone"
          dataKey="total"
          stroke="var(--primary)"
          fill="var(--primary)"
          fillOpacity={0.15}
          name="执行总数"
        />
        <Area
          type="monotone"
          dataKey="completed"
          stroke="var(--muted-foreground)"
          fill="var(--muted-foreground)"
          fillOpacity={0.1}
          name="成功完成"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** 官方 Analytics 的 SimpleBarList 组件结构，接入真实状态/流程分布数据 */
export function SimpleBarList({
  items,
  valueFormatter,
  barClass,
}: {
  items: { name: string; value: number }[];
  valueFormatter: (n: number) => string;
  barClass: string;
}) {
  const max = Math.max(...items.map((i) => i.value), 1);
  if (items.length === 0) {
    return <p className="py-6 text-center text-xs text-[var(--muted-foreground)]">暂无数据</p>;
  }
  return (
    <ul className="space-y-3">
      {items.map((i) => {
        const width = `${Math.round((i.value / max) * 100)}%`;
        return (
          <li key={i.name} className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="mb-1 truncate text-xs text-[var(--muted-foreground)]">{i.name}</div>
              <div className="h-2.5 w-full rounded-full bg-[var(--muted)]">
                <div className={`h-2.5 rounded-full ${barClass}`} style={{ width }} />
              </div>
            </div>
            <div className="ps-2 text-xs font-medium tabular-nums">
              {valueFormatter(i.value)}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
