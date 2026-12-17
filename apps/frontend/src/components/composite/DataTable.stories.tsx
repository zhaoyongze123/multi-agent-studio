import type { Meta, StoryObj } from '@storybook/react-vite';
import { createColumnHelper } from '@tanstack/react-table';
import { DataTable } from './DataTable.tsx';
import { StatusBadge } from './StatusBadge.tsx';

type SampleRow = { id: string; name: string; status: string };
const helper = createColumnHelper<SampleRow>();

const columns = [
  helper.accessor('id', { header: 'ID' }),
  helper.accessor('name', { header: '名称' }),
  helper.accessor('status', {
    header: '状态',
    cell: (info) => <StatusBadge status={info.getValue()} />,
  }),
];

const meta: Meta<typeof DataTable<SampleRow>> = {
  title: 'Composite/DataTable',
  component: DataTable,
};

export default meta;
type Story = StoryObj<typeof DataTable<SampleRow>>;

export const Default: Story = {
  args: {
    data: [
      { id: 'wf_1', name: '出库数据计算与维护流程', status: 'published' },
      { id: 'wf_2', name: '文档审校与归档流程', status: 'draft' },
    ],
    columns,
    searchable: true,
  },
};

export const Loading: Story = {
  args: { data: [], columns, isLoading: true },
};

export const Empty: Story = {
  args: { data: [], columns, emptyTitle: '暂无记录' },
};
