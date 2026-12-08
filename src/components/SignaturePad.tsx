import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, PenTool, Trash2, Upload, X } from 'lucide-react';
import { VALIDATION_LIMITS } from '../types/expense';
import { compressSignatureImage } from '../utils/imageCompress';

interface SignaturePadProps {
  value?: string;
  onChange: (dataUrl: string) => void;
  label?: string;
  helperText?: string;
  compact?: boolean;
}

export function SignaturePad({
  value = '',
  onChange,
  label = 'ลายเซ็นอิเล็กทรอนิกส์',
  helperText = 'วาดลายเซ็นในกรอบ หรืออัปโหลด/ลากวางรูป JPG (ระบบลบพื้นหลังให้อัตโนมัติ)',
  compact = false,
}: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const [hasDrawnStroke, setHasDrawnStroke] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [processingUpload, setProcessingUpload] = useState(false);
  const [autoRemovedNotice, setAutoRemovedNotice] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (value) {
      const img = new Image();
      img.onload = () => {
        const c = canvasRef.current;
        if (!c) return;
        const cctx = c.getContext('2d');
        if (!cctx) return;
        cctx.clearRect(0, 0, c.width, c.height);
        const ratio = Math.min(c.width / (img.width || c.width), c.height / (img.height || c.height), 1);
        const drawW = (img.width || c.width) * ratio;
        const drawH = (img.height || c.height) * ratio;
        const dx = (c.width - drawW) / 2;
        const dy = (c.height - drawH) / 2;
        cctx.drawImage(img, dx, dy, drawW, drawH);
      };
      img.src = value;
      setHasDrawnStroke(true);
    } else {
      setHasDrawnStroke(false);
      setAutoRemovedNotice(false);
    }
  }, [value]);

  const getRelativePoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const exportCanvasDataUrl = () => {
    const canvas = canvasRef.current;
    if (!canvas) return '';
    let dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.length > VALIDATION_LIMITS.SIGNATURE_MAX_CHARS - 2000) {
      dataUrl = canvas.toDataURL('image/webp', 0.85);
    }
    if (dataUrl.length > VALIDATION_LIMITS.SIGNATURE_MAX_CHARS - 2000) {
      const temp = document.createElement('canvas');
      temp.width = 360;
      temp.height = 135;
      const tctx = temp.getContext('2d');
      if (tctx) {
        tctx.drawImage(canvas, 0, 0, temp.width, temp.height);
        dataUrl = temp.toDataURL('image/png');
      }
    }
    return dataUrl;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const pt = getRelativePoint(e);
    drawingRef.current = true;
    lastPointRef.current = pt;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    setHasDrawnStroke(true);
    setAutoRemovedNotice(false);
    setUploadError(null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPointRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = getRelativePoint(e);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPointRef.current = pt;
  };

  const finishStroke = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    const dataUrl = exportCanvasDataUrl();
    if (dataUrl) {
      onChange(dataUrl);
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasDrawnStroke(false);
    setAutoRemovedNotice(false);
    setUploadError(null);
    onChange('');
  };

  const processImageFile = async (file: File) => {
    setUploadError(null);
    setProcessingUpload(true);
    try {
      const compressed = await compressSignatureImage(file);
      setHasDrawnStroke(true);
      setAutoRemovedNotice(true);
      onChange(compressed);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'ไม่สามารถอัปโหลดรูปลายเซ็นได้');
    } finally {
      setProcessingUpload(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processImageFile(file);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await processImageFile(file);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          await processImageFile(file);
          break;
        }
      }
    }
  };

  return (
    <div className="space-y-2" onPaste={(e) => void handlePaste(e)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-xs font-medium text-black dark:text-neutral-200 flex items-center gap-1.5">
            <PenTool className="w-3.5 h-3.5 text-black dark:text-[#FFCC00]" />
            <span>{label}</span>
          </span>
          {helperText && (
            <p className="text-[11px] text-[#696969] dark:text-neutral-400 mt-0.5">{helperText}</p>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <label className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-black dark:text-white rounded-md hover:border-black dark:hover:border-[#FFCC00] cursor-pointer">
            <Upload className="w-3 h-3" />
            <span>{processingUpload ? 'กำลังลบพื้นหลัง...' : 'อัปโหลดรูป (JPG/PNG)'}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileUpload}
              disabled={processingUpload}
              className="sr-only"
            />
          </label>
          {hasDrawnStroke && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-red-700 dark:text-red-400 rounded-md hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
            >
              <Eraser className="w-3 h-3" />
              <span>ล้าง</span>
            </button>
          )}
        </div>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingOver(true);
        }}
        onDragLeave={() => setIsDraggingOver(false)}
        onDrop={(e) => void handleDrop(e)}
        tabIndex={0}
        className={`relative rounded-lg border border-dashed transition-colors overflow-hidden bg-white [background-image:linear-gradient(45deg,#f5f5f5_25%,transparent_25%),linear-gradient(-45deg,#f5f5f5_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#f5f5f5_75%),linear-gradient(-45deg,transparent_75%,#f5f5f5_75%)] [background-size:12px_12px] [background-position:0_0,0_6px,6px_-6px,-6px_0] focus:outline-none focus:ring-1 focus:ring-black dark:focus:ring-[#FFCC00] ${
          isDraggingOver
            ? 'border-[#FFCC00] ring-2 ring-[#FFCC00]/60'
            : 'border-neutral-300 dark:border-neutral-700'
        }`}
      >
        <canvas
          ref={canvasRef}
          width={480}
          height={compact ? 140 : 170}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className={`w-full ${compact ? 'h-28 sm:h-32' : 'h-36 sm:h-40'} touch-none cursor-crosshair block`}
        />
        {!hasDrawnStroke && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4 text-xs text-neutral-400">
            <span>วาดลายเซ็นที่นี่ หรือลากวาง / กดวาง (Ctrl+V) รูป JPG</span>
            <span className="text-[10px] text-neutral-400/90 mt-0.5">
              ระบบลบพื้นหลังสีขาว/กระดาษให้อัตโนมัติ
            </span>
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-8 bottom-4 border-b border-neutral-200" />
      </div>

      {autoRemovedNotice && !uploadError && (
        <p className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
          <Check className="w-3 h-3 shrink-0" />
          <span>นำพื้นหลังออกและจัดขอบลายเซ็นให้โปร่งใสอัตโนมัติแล้ว พร้อมสแตมป์ลงเอกสาร</span>
        </p>
      )}

      {uploadError && (
        <p className="text-[11px] text-red-600 dark:text-red-400">{uploadError}</p>
      )}
    </div>
  );
}

interface SignatureCaptureModalProps {
  isOpen: boolean;
  title: string;
  initialValue?: string;
  allowSaveToProfile?: boolean;
  onClose: () => void;
  onConfirm: (dataUrl: string, saveToProfile: boolean) => Promise<void> | void;
}

export function SignatureCaptureModal({
  isOpen,
  title,
  initialValue = '',
  allowSaveToProfile = true,
  onClose,
  onConfirm,
}: SignatureCaptureModalProps) {
  const [draft, setDraft] = useState(initialValue);
  const [saveToProfile, setSaveToProfile] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDraft(initialValue);
      setSaveToProfile(true);
      setSaving(false);
    }
  }, [isOpen, initialValue]);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await onConfirm(draft, saveToProfile);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/60 flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl w-full max-w-lg p-5 space-y-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-black dark:text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างลายเซ็น"
            className="p-1.5 rounded-lg text-[#696969] dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <SignaturePad value={draft} onChange={setDraft} />

        {allowSaveToProfile && (
          <label className="flex items-center gap-2 text-xs text-black dark:text-neutral-200 cursor-pointer">
            <input
              type="checkbox"
              checked={saveToProfile}
              onChange={(e) => setSaveToProfile(e.target.checked)}
              className="rounded border-neutral-300 text-black focus:ring-0"
            />
            <span>บันทึกลายเซ็นนี้เป็นลายเซ็นประจำบัญชีของฉันเพื่อใช้สแตมป์ครั้งถัดไป</span>
          </label>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
          {draft && (
            <button
              type="button"
              onClick={() => setDraft('')}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg cursor-pointer mr-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>ลบลายเซ็น</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white cursor-pointer"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            disabled={!draft || saving}
            onClick={() => void handleConfirm()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{saving ? 'กำลังบันทึก...' : 'ใช้ลายเซ็นนี้สแตมป์'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
