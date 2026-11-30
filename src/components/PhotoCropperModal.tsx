import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { Check, RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  clampOffset,
  estimateDataUrlBytes,
  getAspectRatioValue,
  getOutputDimensions,
  type CropAspectRatio,
} from '../domain/crop';

interface PhotoCropperModalProps {
  imageSrc: string;
  maxPhotoSizeKb: number;
  onCancel: () => void;
  onConfirm: (croppedDataUrl: string) => void;
}

export function PhotoCropperModal({
  imageSrc,
  maxPhotoSizeKb,
  onCancel,
  onConfirm,
}: PhotoCropperModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [aspect, setAspect] = useState<CropAspectRatio>('3:4');
  const [zoom, setZoom] = useState<number>(1.15);
  const [rotation, setRotation] = useState<number>(0);
  const [offsetX, setOffsetX] = useState<number>(0);
  const [offsetY, setOffsetY] = useState<number>(0);
  const [imgLoaded, setImgLoaded] = useState<boolean>(false);
  const [dragState, setDragState] = useState<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const [cropError, setCropError] = useState('');

  const VIEWPORT_SIZE = 340;

  const getCropBox = useCallback(() => {
    const ratio = getAspectRatioValue(aspect);
    if (ratio <= 1) {
      const h = 280;
      const w = Math.round(h * ratio);
      return { w, h, x: (VIEWPORT_SIZE - w) / 2, y: (VIEWPORT_SIZE - h) / 2 };
    }
    const w = 280;
    const h = Math.round(w / ratio);
    return { w, h, x: (VIEWPORT_SIZE - w) / 2, y: (VIEWPORT_SIZE - h) / 2 };
  }, [aspect]);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setImgLoaded(true);
    };
    img.src = imageSrc;
  }, [imageSrc]);

  const drawPreview = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const crop = getCropBox();
    const isQuarterTurn = rotation % 180 !== 0;
    const natW = isQuarterTurn ? img.naturalHeight : img.naturalWidth;
    const natH = isQuarterTurn ? img.naturalWidth : img.naturalHeight;

    const baseScale = Math.max(crop.w / natW, crop.h / natH);
    const scale = baseScale * zoom;
    const drawnW = natW * scale;
    const drawnH = natH * scale;

    const clampedX = clampOffset(offsetX, drawnW, crop.w);
    const clampedY = clampOffset(offsetY, drawnH, crop.h);

    ctx.clearRect(0, 0, VIEWPORT_SIZE, VIEWPORT_SIZE);
    ctx.fillStyle = '#070D1A';
    ctx.fillRect(0, 0, VIEWPORT_SIZE, VIEWPORT_SIZE);

    ctx.save();
    ctx.translate(VIEWPORT_SIZE / 2 + clampedX, VIEWPORT_SIZE / 2 + clampedY);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(
      img,
      (-img.naturalWidth * scale) / 2,
      (-img.naturalHeight * scale) / 2,
      img.naturalWidth * scale,
      img.naturalHeight * scale
    );
    ctx.restore();

    // Darken outside crop frame
    ctx.fillStyle = 'rgba(7, 13, 26, 0.65)';
    ctx.fillRect(0, 0, VIEWPORT_SIZE, crop.y);
    ctx.fillRect(0, crop.y + crop.h, VIEWPORT_SIZE, VIEWPORT_SIZE - (crop.y + crop.h));
    ctx.fillRect(0, crop.y, crop.x, crop.h);
    ctx.fillRect(crop.x + crop.w, crop.y, VIEWPORT_SIZE - (crop.x + crop.w), crop.h);

    // Crop frame border & rule-of-thirds grid
    ctx.strokeStyle = '#60A5FA';
    ctx.lineWidth = 2;
    ctx.strokeRect(crop.x, crop.y, crop.w, crop.h);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 2; i++) {
      const gx = crop.x + (crop.w * i) / 3;
      const gy = crop.y + (crop.h * i) / 3;
      ctx.beginPath();
      ctx.moveTo(gx, crop.y);
      ctx.lineTo(gx, crop.y + crop.h);
      ctx.moveTo(crop.x, gy);
      ctx.lineTo(crop.x + crop.w, gy);
      ctx.stroke();
    }
  }, [getCropBox, offsetX, offsetY, rotation, zoom]);

  useEffect(() => {
    if (imgLoaded) {
      drawPreview();
    }
  }, [imgLoaded, drawPreview]);

  function handlePointerDown(e: PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragState({
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: offsetX,
      origY: offsetY,
    });
  }

  function handlePointerMove(e: PointerEvent<HTMLCanvasElement>) {
    if (!dragState.active || !imgRef.current) return;
    const crop = getCropBox();
    const img = imgRef.current;
    const isQuarterTurn = rotation % 180 !== 0;
    const natW = isQuarterTurn ? img.naturalHeight : img.naturalWidth;
    const natH = isQuarterTurn ? img.naturalWidth : img.naturalHeight;
    const scale = Math.max(crop.w / natW, crop.h / natH) * zoom;

    const nextX = clampOffset(
      dragState.origX + (e.clientX - dragState.startX),
      natW * scale,
      crop.w
    );
    const nextY = clampOffset(
      dragState.origY + (e.clientY - dragState.startY),
      natH * scale,
      crop.h
    );
    setOffsetX(nextX);
    setOffsetY(nextY);
  }

  function handlePointerUp() {
    setDragState((s) => ({ ...s, active: false }));
  }

  function handleApplyCrop() {
    const img = imgRef.current;
    if (!img) return;
    setCropError('');

    const crop = getCropBox();
    const outDims = getOutputDimensions(aspect, 480);
    const outCanvas = document.createElement('canvas');
    outCanvas.width = outDims.width;
    outCanvas.height = outDims.height;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) return;

    const isQuarterTurn = rotation % 180 !== 0;
    const natW = isQuarterTurn ? img.naturalHeight : img.naturalWidth;
    const natH = isQuarterTurn ? img.naturalWidth : img.naturalHeight;
    const previewScale = Math.max(crop.w / natW, crop.h / natH) * zoom;
    const ratioToOutput = outDims.width / crop.w;

    const clampedX = clampOffset(offsetX, natW * previewScale, crop.w);
    const clampedY = clampOffset(offsetY, natH * previewScale, crop.h);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outDims.width, outDims.height);
    ctx.save();
    ctx.translate(
      outDims.width / 2 + clampedX * ratioToOutput,
      outDims.height / 2 + clampedY * ratioToOutput
    );
    ctx.rotate((rotation * Math.PI) / 180);
    const outScale = previewScale * ratioToOutput;
    ctx.drawImage(
      img,
      (-img.naturalWidth * outScale) / 2,
      (-img.naturalHeight * outScale) / 2,
      img.naturalWidth * outScale,
      img.naturalHeight * outScale
    );
    ctx.restore();

    const maxBytes = maxPhotoSizeKb * 1024;
    let exported = '';
    for (const quality of [0.92, 0.82, 0.72, 0.6, 0.48]) {
      const candidate = outCanvas.toDataURL('image/jpeg', quality);
      if (estimateDataUrlBytes(candidate) <= maxBytes) {
        exported = candidate;
        break;
      }
      exported = candidate;
    }

    if (estimateDataUrlBytes(exported) > maxBytes) {
      setCropError(`Cropped JPEG still exceeds ${maxPhotoSizeKb} KB limit. Please choose a smaller image.`);
      return;
    }

    onConfirm(exported);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Crop Applicant Photo"
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="surface-glass rounded-2xl max-w-md w-full p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="font-display text-base font-bold text-white">Crop Applicant Photo</h3>
            <p className="text-xs text-slate-400">Drag to align face inside the frame before submitting</p>
          </div>
          <button
            type="button"
            aria-label="Close photo cropper"
            onClick={onCancel}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex justify-center">
          <canvas
            ref={canvasRef}
            width={VIEWPORT_SIZE}
            height={VIEWPORT_SIZE}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="rounded-xl border border-slate-700 cursor-grab active:cursor-grabbing touch-none max-w-full"
          />
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
              {(['3:4', '1:1', '4:3'] as CropAspectRatio[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setAspect(r);
                    setOffsetX(0);
                    setOffsetY(0);
                  }}
                  className={`px-2.5 py-1 rounded text-xs font-mono-num ${
                    aspect === r ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setRotation((r) => (r + 90) % 360)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Rotate 90°</span>
            </button>
          </div>

          <div className="flex items-center gap-3">
            <ZoomOut className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              aria-label="Crop zoom level"
              type="range"
              min="1"
              max="3"
              step="0.05"
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="flex-1 accent-blue-500"
            />
            <ZoomIn className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="text-xs font-mono-num text-slate-300 w-10 text-right">
              {zoom.toFixed(1)}x
            </span>
          </div>
        </div>

        {cropError && (
          <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">
            {cropError}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApplyCrop}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Crop &amp; Use Photo</span>
          </button>
        </div>
      </div>
    </div>
  );
}
