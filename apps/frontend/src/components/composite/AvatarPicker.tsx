import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react';
import { RotateCcw, Upload, ZoomIn } from 'lucide-react';
import type { ResourceAvatarDto, ResourceAvatarTone } from '@studio/contracts';
import { studioApi } from '@/lib/api';
import { cn } from '../../lib/utils.ts';
import { Button } from '../ui/button.tsx';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog.tsx';
import { Slider } from '../ui/slider.tsx';
import {
  PRESET_AVATAR_ICONS,
  PRESET_AVATAR_TONES,
  ResourceAvatar,
} from './ResourceAvatar.tsx';

export interface AvatarPickerProps {
  value?: ResourceAvatarDto | null;
  name: string;
  fallbackIcon?: string;
  fallbackTone?: ResourceAvatarTone;
  onChange: (next: ResourceAvatarDto | null) => void;
  disabled?: boolean;
}

const CROP_VIEWPORT_PX = 224;
const EXPORT_SIZE_PX = 256;

export function AvatarPicker({
  value,
  name,
  fallbackIcon = 'layers',
  fallbackTone = 'indigo',
  onChange,
  disabled = false,
}: AvatarPickerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  // Cropper dialog state
  const [cropOpen, setCropOpen] = useState(false);
  const [rawImageSrc, setRawImageSrc] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStateRef = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(
    null,
  );
  const loadedImgRef = useRef<HTMLImageElement | null>(null);

  const activeIcon = (value?.kind === 'preset' ? value.presetIcon : undefined) || fallbackIcon;
  const activeTone: ResourceAvatarTone =
    value?.kind === 'preset' ? (value.colorTone ?? fallbackTone) : fallbackTone;

  useEffect(() => {
    if (!rawImageSrc) return;
    const img = new Image();
    img.onload = () => {
      loadedImgRef.current = img;
      setNaturalSize({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    };
    img.src = rawImageSrc;
  }, [rawImageSrc]);

  const baseScale = Math.max(
    CROP_VIEWPORT_PX / Math.max(1, naturalSize.w),
    CROP_VIEWPORT_PX / Math.max(1, naturalSize.h),
  );
  const renderedWidth = naturalSize.w * baseScale * zoom;
  const renderedHeight = naturalSize.h * baseScale * zoom;
  const maxOffsetX = Math.max(0, (renderedWidth - CROP_VIEWPORT_PX) / 2);
  const maxOffsetY = Math.max(0, (renderedHeight - CROP_VIEWPORT_PX) / 2);

  function clampOffset(nextX: number, nextY: number, nextZoom = zoom) {
    const rw = naturalSize.w * baseScale * nextZoom;
    const rh = naturalSize.h * baseScale * nextZoom;
    const mx = Math.max(0, (rw - CROP_VIEWPORT_PX) / 2);
    const my = Math.max(0, (rh - CROP_VIEWPORT_PX) / 2);
    return {
      x: Math.min(mx, Math.max(-mx, nextX)),
      y: Math.min(my, Math.max(-my, nextY)),
    };
  }

  function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    setUploadError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setUploadError('仅支持 PNG、JPEG 或 WebP 格式图片。');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('原图大小不能超过 5 MB。');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawImageSrc(reader.result);
        setCropOpen(true);
      }
    };
    reader.readAsDataURL(file);
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragStateRef.current) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    setOffset(clampOffset(dragStateRef.current.originX + dx, dragStateRef.current.originY + dy));
  }

  function handlePointerUp(e: PointerEvent<HTMLDivElement>) {
    if (dragStateRef.current) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      dragStateRef.current = null;
    }
  }

  async function handleConfirmCrop() {
    const img = loadedImgRef.current;
    if (!img) return;
    setUploading(true);
    setUploadError(null);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = EXPORT_SIZE_PX;
      canvas.height = EXPORT_SIZE_PX;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('浏览器不支持 Canvas 裁剪。');

      const ratio = EXPORT_SIZE_PX / CROP_VIEWPORT_PX;
      const drawW = renderedWidth * ratio;
      const drawH = renderedHeight * ratio;
      const drawX = (EXPORT_SIZE_PX - drawW) / 2 + offset.x * ratio;
      const drawY = (EXPORT_SIZE_PX - drawH) / 2 + offset.y * ratio;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, drawX, drawY, drawW, drawH);

      let dataUrl = canvas.toDataURL('image/png');
      if (dataUrl.length > 900_000) {
        dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      }

      const uploaded = await studioApi.uploadAvatarAsset(dataUrl);
      onChange({ kind: 'image', imageUrl: uploaded.url });
      setCropOpen(false);
      setRawImageSrc(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : '头像上传失败');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ResourceAvatar
            avatar={value}
            name={name || '未命名资源'}
            fallbackIcon={fallbackIcon}
            fallbackTone={fallbackTone}
            size="xl"
            data-testid="avatar-picker-preview"
          />
          <div className="space-y-0.5">
            <div className="text-xs font-medium text-[var(--foreground)]">资源头像 / 品牌图标</div>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              {value?.kind === 'image'
                ? '已使用自定义上传图片，将在应用广场、对话栏与拓扑节点同步生效'
                : '支持上传 1:1 裁剪图片，或从下方选择预设图标与色系'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleFileSelected}
            disabled={disabled}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => fileInputRef.current?.click()}
            data-testid="avatar-upload-btn"
          >
            <Upload className="h-3.5 w-3.5" />
            {value?.kind === 'image' ? '更换图片' : '上传图片'}
          </Button>
          {value && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() => onChange(null)}
              data-testid="avatar-reset-btn"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              恢复默认
            </Button>
          )}
        </div>
      </div>

      {uploadError && (
        <p className="text-xs text-[var(--destructive)]" role="alert">
          {uploadError}
        </p>
      )}

      {/* Tone palette */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-medium text-[var(--muted-foreground)]">图标色系</span>
        <div className="flex flex-wrap items-center gap-2">
          {PRESET_AVATAR_TONES.map((tone) => {
            const selected = value?.kind !== 'image' && activeTone === tone.id;
            return (
              <button
                key={tone.id}
                type="button"
                disabled={disabled}
                title={tone.label}
                aria-label={`色系：${tone.label}`}
                aria-pressed={selected}
                onClick={() =>
                  onChange({
                    kind: 'preset',
                    presetIcon: activeIcon,
                    colorTone: tone.id,
                  })
                }
                className={cn(
                  'inline-flex h-6 w-6 items-center justify-center rounded-full transition-transform hover:scale-105',
                  selected
                    ? 'ring-2 ring-[var(--primary)] ring-offset-2 ring-offset-[var(--card)]'
                    : 'ring-1 ring-[var(--border)]',
                )}
              >
                <span className={cn('h-4 w-4 rounded-full', tone.swatchClass)} />
              </button>
            );
          })}
        </div>
      </div>

      {/* Preset icon grid */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-medium text-[var(--muted-foreground)]">预设图标</span>
        <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-9">
          {PRESET_AVATAR_ICONS.map((preset) => {
            const Icon = preset.icon;
            const selected = value?.kind === 'preset' && value.presetIcon === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={disabled}
                title={preset.label}
                aria-label={`图标：${preset.label}`}
                aria-pressed={selected}
                onClick={() =>
                  onChange({
                    kind: 'preset',
                    presetIcon: preset.id,
                    colorTone: activeTone,
                  })
                }
                className={cn(
                  'flex h-8 w-full items-center justify-center rounded-lg border transition-colors',
                  selected
                    ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]'
                    : 'border-transparent bg-[var(--card)] text-[var(--muted-foreground)] hover:border-[var(--border)] hover:text-[var(--foreground)]',
                )}
              >
                <Icon className="h-4 w-4" />
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive 1:1 Cropper Dialog */}
      <Dialog
        open={cropOpen}
        onOpenChange={(next) => {
          if (!uploading) {
            setCropOpen(next);
            if (!next) setRawImageSrc(null);
          }
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>裁剪头像（1:1）</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col items-center gap-4 py-2">
            <div
              className="relative h-56 w-56 cursor-grab touch-none overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--muted)] select-none active:cursor-grabbing"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              {rawImageSrc && (
                <img
                  src={rawImageSrc}
                  alt="裁剪预览"
                  draggable={false}
                  style={{
                    width: `${renderedWidth}px`,
                    height: `${renderedHeight}px`,
                    transform: `translate(${(CROP_VIEWPORT_PX - renderedWidth) / 2 + offset.x}px, ${(CROP_VIEWPORT_PX - renderedHeight) / 2 + offset.y}px)`,
                  }}
                  className="pointer-events-none max-w-none select-none"
                />
              )}
              <div className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-[var(--foreground)]/15" />
            </div>

            <div className="flex w-full items-center gap-3 px-1">
              <ZoomIn className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
              <Slider
                value={[zoom]}
                min={1}
                max={3}
                step={0.05}
                aria-label="头像缩放比例"
                onValueChange={(vals) => {
                  const nextZoom = vals[0] ?? 1;
                  setZoom(nextZoom);
                  setOffset((prev) => clampOffset(prev.x, prev.y, nextZoom));
                }}
              />
              <span className="w-10 text-right text-xs tabular-nums text-[var(--muted-foreground)]">
                {Math.round(zoom * 100)}%
              </span>
            </div>

            {maxOffsetX > 0 || maxOffsetY > 0 ? (
              <p className="text-[11px] text-[var(--muted-foreground)]">
                拖动图片可调整显示区域，导出为 256×256 高清图标
              </p>
            ) : (
              <p className="text-[11px] text-[var(--muted-foreground)]">
                放大后可拖动图片微调构图位置
              </p>
            )}

            <div className="flex w-full items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploading}
                onClick={() => {
                  setCropOpen(false);
                  setRawImageSrc(null);
                }}
              >
                取消
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={uploading}
                onClick={() => void handleConfirmCrop()}
              >
                {uploading ? '上传中...' : '应用裁剪并上传'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
