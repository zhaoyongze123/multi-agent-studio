import type {
  AttachmentAdapter,
  CompleteAttachment,
  PendingAttachment,
} from '@assistant-ui/react';
import { toast } from 'sonner';
import { studioApi } from '@/lib/api';

const SUPPORTED_EXTENSIONS = /\.(md|txt|json|csv|tsv|xml|yaml|yml|log|pdf|xlsx|xls|png|jpg|jpeg|webp|svg)$/i;
const BINARY_ATTACHMENT_EXTENSIONS = /\.(pdf|xlsx|xls|png|jpg|jpeg|webp)$/i;
const IMAGE_EXTENSIONS = /\.(png|jpe?g|webp|gif|svg)$/i;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** 官方 useAttachmentSrc 仅在 attachment.type === 'image' 时渲染预览，图片必须按契约标记为 image */
function resolveAttachmentType(file: File): 'image' | 'document' {
  return file.type.toLowerCase().startsWith('image/') || IMAGE_EXTENSIONS.test(file.name)
    ? 'image'
    : 'document';
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
}

export function createStudioAttachmentAdapter(
  ensureConversationId: (titleHint?: string) => Promise<string>,
): AttachmentAdapter {
  return {
    accept:
      '.md,.txt,.json,.csv,.tsv,.xml,.yaml,.yml,.log,.pdf,.xlsx,.xls,.png,.jpg,.jpeg,.webp,.svg,text/*,application/json,application/pdf,image/*',
    async add({ file }): Promise<PendingAttachment> {
      if (!SUPPORTED_EXTENSIONS.test(file.name)) {
        const msg = `暂不支持该文件格式「${file.name}」，请上传文本、PDF、Excel 或图片文件`;
        toast.error(msg);
        throw new Error(msg);
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        const msg = `文件「${file.name}」超过 ${MAX_ATTACHMENT_BYTES / (1024 * 1024)}MB 限制，请压缩后重试`;
        toast.error(msg);
        throw new Error(msg);
      }
      return {
        id: `pending_${crypto.randomUUID().slice(0, 8)}`,
        type: resolveAttachmentType(file),
        name: file.name,
        contentType: file.type || 'application/octet-stream',
        file,
        status: { type: 'requires-action', reason: 'composer-send' },
      };
    },
    async send(attachment): Promise<CompleteAttachment> {
      const convId = await ensureConversationId('新对话');
      const isBinary = BINARY_ATTACHMENT_EXTENSIONS.test(attachment.name);
      const contentBase64 = isBinary ? await fileToBase64(attachment.file) : undefined;
      const contentText = isBinary
        ? `[二进制文件: ${attachment.name} (${attachment.file.size} bytes)]`
        : await attachment.file.text();
      const uploaded = await studioApi.uploadAttachment(convId, {
        name: attachment.name,
        mimeType: attachment.contentType || 'application/octet-stream',
        contentText,
        ...(contentBase64 ? { contentBase64 } : {}),
      });
      return {
        ...attachment,
        id: uploaded.id,
        status: { type: 'complete' },
        content: [{ type: 'text', text: uploaded.id }],
      };
    },
    async remove() {
      // Local composer attachment removal before send requires no server call
    },
  };
}
