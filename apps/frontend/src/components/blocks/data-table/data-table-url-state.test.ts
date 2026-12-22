import { describe, expect, it } from 'vitest';
import {
  createDefaultDataTableState,
  getDataTablePageCount,
  parseDataTableUrlState,
  resolveDataTableUpdater,
  writeDataTableUrlState,
} from './data-table-url-state';

describe('data table url state', () => {
  it('parses defaults and ignores invalid params', () => {
    const state = parseDataTableUrlState(
      new URLSearchParams('dt_page=abc&dt_pageSize=-3&dt_sort=bad&dt_filter_status=not-json'),
    );
    expect(state).toEqual(createDefaultDataTableState(10));

    const valid = parseDataTableUrlState(
      new URLSearchParams(
        'dt_q=客户&dt_page=3&dt_pageSize=20&dt_sort=name:desc,status:asc&dt_filter_status=%5B%22published%22%2C%22draft%22%5D',
      ),
    );
    expect(valid).toEqual({
      globalFilter: '客户',
      sorting: [
        { id: 'name', desc: true },
        { id: 'status', desc: false },
      ],
      columnFilters: [{ id: 'status', value: ['published', 'draft'] }],
      pagination: { pageIndex: 2, pageSize: 20 },
    });
  });

  it('writes non-default state only and preserves unrelated query params', () => {
    const current = new URLSearchParams('tab=members&dt_q=old&dt_filter_role=%5B%22admin%22%5D');
    const next = writeDataTableUrlState(current, {
      globalFilter: '张三',
      sorting: [{ id: 'displayName', desc: false }],
      columnFilters: [{ id: 'role', value: ['admin'] }],
      pagination: { pageIndex: 1, pageSize: 20 },
    });
    expect(next.get('tab')).toBe('members');
    expect(next.get('dt_q')).toBe('张三');
    expect(next.get('dt_sort')).toBe('displayName:asc');
    expect(next.get('dt_filter_role')).toBe('["admin"]');
    expect(next.get('dt_page')).toBe('2');
    expect(next.get('dt_pageSize')).toBe('20');

    const cleared = writeDataTableUrlState(next, createDefaultDataTableState(10));
    expect(cleared.get('tab')).toBe('members');
    expect(cleared.get('dt_q')).toBeNull();
    expect(cleared.get('dt_sort')).toBeNull();
    expect(cleared.get('dt_filter_role')).toBeNull();
    expect(cleared.get('dt_page')).toBeNull();
    expect(cleared.get('dt_pageSize')).toBeNull();
  });

  it('isolates multiple tables by prefix', () => {
    const search = new URLSearchParams('users_q=alice&logs_page=4');
    const users = parseDataTableUrlState(search, 'users');
    const logs = parseDataTableUrlState(search, 'logs');
    expect(users.globalFilter).toBe('alice');
    expect(users.pagination.pageIndex).toBe(0);
    expect(logs.globalFilter).toBe('');
    expect(logs.pagination.pageIndex).toBe(3);

    const updated = writeDataTableUrlState(search, users, 'users');
    expect(updated.get('logs_page')).toBe('4');
    expect(updated.get('users_q')).toBe('alice');
  });

  it('resolves updater functions and computes server page counts', () => {
    expect(resolveDataTableUpdater(2, 1)).toBe(2);
    expect(resolveDataTableUpdater((old: number) => old + 1, 1)).toBe(2);
    expect(getDataTablePageCount(0, 10)).toBe(1);
    expect(getDataTablePageCount(21, 10)).toBe(3);
    expect(getDataTablePageCount(10, 0)).toBe(10);
  });
});
