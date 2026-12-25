import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent } from 'react';
import { Check, Loader2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface AvatarCropModalProps {
  file: File | null;
  uploading: boolean;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => void;
}

const FRAME_SIZE = 272;
const OUTPUT_SIZE = 512;

export function AvatarCropModal({
  file,
  uploading,
  onCancel,
  onConfirm,
}: AvatarCropModalProps) {
  const { t } = useTranslation();
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [cropping, setCropping] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    originX: number;
    originY: number;
  } | null>(null);

  useEffect(() => {
    if (!file) {
      setImageUrl(null);
      setNaturalSize(null);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      return;
    }

    const url = URL.createObjectURL(file);
    setImageUrl(url);
    setZoom(1);
    setOffset({ x: 0, y: 0 });

    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setNaturalSize({ w: img.naturalWidth || img.width, h: img.naturalHeight || img.height });
    };
    img.src = url;

    return () => {
      URL.revokeObjectURL(url);
      imgRef.current = null;
    };
  }, [file]);

  if (!file || !imageUrl) return null;

  const baseScale = naturalSize
    ? Math.max(FRAME_SIZE / naturalSize.w, FRAME_SIZE / naturalSize.h)
    : 1;

  const clampOffset = (x: number, y: number, targetZoom: number) => {
    if (!naturalSize) return { x: 0, y: 0 };
    const renderedW = naturalSize.w * baseScale * targetZoom;
    const renderedH = naturalSize.h * baseScale * targetZoom;
    const maxX = Math.max(0, (renderedW - FRAME_SIZE) / 2);
    const maxY = Math.max(0, (renderedH - FRAME_SIZE) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, x)),
      y: Math.min(maxY, Math.max(-maxY, y)),
    };
  };

  const applyZoom = (nextZoomRaw: number) => {
    const nextZoom = Math.min(3, Math.max(1, Number(nextZoomRaw.toFixed(2))));
    setZoom(nextZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, nextZoom));
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (uploading || cropping) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.clientX;
    const dy = e.clientY - dragStartRef.current.clientY;
    setOffset(
      clampOffset(dragStartRef.current.originX + dx, dragStartRef.current.originY + dy, zoom)
    );
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
  };

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    applyZoom(zoom + (e.deltaY < 0 ? 0.12 : -0.12));
  };

  const handleConfirmCrop = async () => {
    const img = imgRef.current;
    if (!img || !naturalSize || cropping || uploading) return;

    setCropping(true);
    try {
      const totalScale = baseScale * zoom;
      const renderedW = naturalSize.w * totalScale;
      const renderedH = naturalSize.h * totalScale;
      const imgLeft = FRAME_SIZE / 2 + offset.x - renderedW / 2;
      const imgTop = FRAME_SIZE / 2 + offset.y - renderedH / 2;

      const sx = Math.max(0, (0 - imgLeft) / totalScale);
      const sy = Math.max(0, (0 - imgTop) / totalScale);
      const sw = Math.min(naturalSize.w - sx, FRAME_SIZE / totalScale);
      const sh = Math.min(naturalSize.h - sy, FRAME_SIZE / totalScale);

      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        onConfirm(file);
        return;
      }

      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/webp', 0.88)
      );

      if (!blob) {
        onConfirm(file);
        return;
      }

      const croppedFile = new File([blob], `avatar-${Date.now()}.webp`, {
        type: 'image/webp',
      });
      onConfirm(croppedFile);
    } finally {
      setCropping(false);
    }
  };

  const totalScale = baseScale * zoom;
  const renderedW = (naturalSize?.w ?? FRAME_SIZE) * totalScale;
  const renderedH = (naturalSize?.h ?? FRAME_SIZE) * totalScale;
  const busy = uploading || cropping;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-navy-700 dark:bg-navy-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              {t('profile.cropTitle')}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t('profile.cropHint')}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label={t('common.cancel')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-navy-700 dark:text-slate-300 dark:hover:bg-navy-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Interactive Drag & Zoom Square Frame */}
        <div className="flex justify-center">
          <div
            style={{ width: FRAME_SIZE, height: FRAME_SIZE }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            className="relative cursor-grab touch-none overflow-hidden rounded-2xl bg-slate-900 ring-2 ring-purple-500/40 select-none active:cursor-grabbing"
          >
            <img
              src={imageUrl}
              alt="Crop preview"
              draggable={false}
              style={{
                width: renderedW,
                height: renderedH,
                left: FRAME_SIZE / 2 + offset.x - renderedW / 2,
                top: FRAME_SIZE / 2 + offset.y - renderedH / 2,
              }}
              className="pointer-events-none absolute max-w-none"
            />
            {/* Circular guide overlay so avatar looks great everywhere */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-3 rounded-full border-2 border-white/80 shadow-[0_0_0_9999px_rgba(15,23,42,0.52)]"
            />
          </div>
        </div>

        {/* Zoom Slider */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span>{t('profile.zoomLabel')}</span>
            <span>{zoom.toFixed(2)}×</span>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={busy || zoom <= 1}
              onClick={() => applyZoom(zoom - 0.15)}
              aria-label="Zoom out"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-navy-700 dark:text-slate-200 dark:hover:bg-navy-800"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              disabled={busy}
              onChange={(e) => applyZoom(parseFloat(e.target.value))}
              className="h-2 flex-1 cursor-pointer accent-purple-600"
            />
            <button
              type="button"
              disabled={busy || zoom >= 3}
              onClick={() => applyZoom(zoom + 0.15)}
              aria-label="Zoom in"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-navy-700 dark:text-slate-200 dark:hover:bg-navy-800"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="uni-btn-secondary px-4 py-2 text-xs"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={busy || !naturalSize}
            onClick={() => void handleConfirmCrop()}
            className="uni-btn-primary px-4 py-2 text-xs"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            <span>{busy ? t('profile.uploading') : t('profile.saveCrop')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
