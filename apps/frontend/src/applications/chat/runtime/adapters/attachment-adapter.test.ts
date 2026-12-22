import type { PendingAttachment } from '@assistant-ui/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createStudioAttachmentAdapter } from './attachment-adapter';

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));

vi.mock('sonner', () => ({ toast: { error: toastError } }));
vi.mock('@/lib/api', () => ({ studioApi: { uploadAttachment: vi.fn() } }));

describe('createStudioAttachmentAdapter.add', () => {
  const adapter = createStudioAttachmentAdapter(async () => 'conv_1');

  beforeEach(() => {
    toastError.mockClear();
  });

  it('rejects files over 10MB with a friendly toast', async () => {
    const file = new File(['x'], 'shanghaofan-menu.jpg', { type: 'image/jpeg' });
    Object.defineProperty(file, 'size', { value: 10 * 1024 * 1024 + 1 });

    await expect(adapter.add({ file } as never)).rejects.toThrow('超过 10MB 限制，请压缩后重试');
    expect(toastError).toHaveBeenCalledWith(expect.stringContaining('超过 10MB 限制，请压缩后重试'));
  });

  it('rejects unsupported extensions with a friendly toast', async () => {
    const file = new File(['x'], 'setup.exe', { type: 'application/octet-stream' });

    await expect(adapter.add({ file } as never)).rejects.toThrow('暂不支持该文件格式');
    expect(toastError).toHaveBeenCalledWith(expect.stringContaining('暂不支持该文件格式'));
  });

  it('accepts a small image and marks it as image type for official preview', async () => {
    const file = new File(['x'], 'small.png', { type: 'image/png' });

    const pending = (await adapter.add({ file } as never)) as PendingAttachment;

    expect(pending.name).toBe('small.png');
    expect(pending.type).toBe('image');
    expect(pending.file).toBe(file);
    expect(pending.status).toEqual({ type: 'requires-action', reason: 'composer-send' });
    expect(toastError).not.toHaveBeenCalled();
  });

  it('detects image attachments by extension when MIME is empty', async () => {
    const file = new File(['x'], 'photo.JPG', { type: '' });

    const pending = (await adapter.add({ file } as never)) as PendingAttachment;

    expect(pending.type).toBe('image');
  });

  it('marks non-image documents as document type', async () => {
    const file = new File(['# notes'], 'notes.md', { type: 'text/markdown' });

    const pending = (await adapter.add({ file } as never)) as PendingAttachment;

    expect(pending.type).toBe('document');
  });
});
