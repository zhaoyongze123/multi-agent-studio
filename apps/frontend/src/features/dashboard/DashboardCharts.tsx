import { Inbox } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardSnapshot } from '@studio/contracts';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';

function formatDayTick(value: string): string {
  return value.length >= 10 ? value.slice(5) : value;
}

const executionChartConfig = {
  total: {
    label: '执行次数',
    color: 'var(--primary)',
  },
} satisfies ChartConfig;

const analyticsChartConfig = {
  total: {
    label: '执行总数',
    color: 'var(--primary)',
  },
  completed: {
    label: '成功完成',
    color: 'var(--muted-foreground)',
  },
} satisfies ChartConfig;

/** 执行趋势柱状图（官方 Chart 组件 + 真实 30 天执行数据） */
export function ExecutionTrendChart({ data }: { data: DashboardSnapshot['trend'] }) {
  return (
    <ChartContainer config={executionChartConfig} className="h-[350px] w-full">
      <BarChart accessibilityLayer data={data}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          tickMargin={10}
          tickFormatter={formatDayTick}
          interval="preserveStartEnd"
        />
        <YAxis tickLine={false} axisLine={false} allowDecimals={false} />
        <ChartTooltip content={<ChartTooltipContent />} cursor={false} />
        <Bar dataKey="total" fill="var(--color-total)" radius={4} />
      </BarChart>
    </ChartContainer>
  );
}

/** 执行与成功趋势面积图（官方 Chart 组件 + 真实执行数据） */
export function AnalyticsTrendChart({ data }: { data: DashboardSnapshot['trend'] }) {
  return (
    <ChartContainer config={analyticsChartConfig} className="h-[300px] w-full">
      <AreaChart accessibilityLayer data={data}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          tickMargin={10}
          tickFormatter={formatDayTick}
          interval="preserveStartEnd"
        />
        <YAxis tickLine={false} axisLine={false} allowDecimals={false} />
        <ChartTooltip content={<ChartTooltipContent indicator="dot" />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Area
          dataKey="total"
          type="natural"
          fill="var(--color-total)"
          fillOpacity={0.3}
          stroke="var(--color-total)"
        />
        <Area
          dataKey="completed"
          type="natural"
          fill="var(--color-completed)"
          fillOpacity={0.2}
          stroke="var(--color-completed)"
        />
      </AreaChart>
    </ChartContainer>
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
    return (
      <Empty className="border-0 p-0">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Inbox aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>暂无数据</EmptyTitle>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {items.map((i) => {
        const width = `${Math.round((i.value / max) * 100)}%`;
        return (
          <li key={i.name} className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="mb-1 truncate text-xs text-muted-foreground">{i.name}</div>
              <div className="h-2.5 w-full rounded-full bg-muted">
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
