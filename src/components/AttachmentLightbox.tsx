import { useEffect, useState } from 'react';
import { Download, FileText, RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { ExpenseAttachment, PendingAttachmentDraft } from '../types/expense';
import { StaffRequestAttachment } from '../types/staffRequest';
import { formatBytes } from '../utils/format';

interface AttachmentLightboxProps {
  attachment: ExpenseAttachment | StaffRequestAttachment | PendingAttachmentDraft | null;
  onClose: () => void;
}

function dataUrlToBlobUrl(dataUrl: string): string | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/pdf';
    const bstr = atob(parts[1]);
    const u8arr = new Uint8Array(bstr.length);
    for (let i = 0; i < bstr.length; i++) {
      u8arr[i] = bstr.charCodeAt(i);
    }
    return URL.createObjectURL(new Blob([u8arr], { type: mime }));
  } catch {
    return null;
  }
}

export function AttachmentLightbox({ attachment, onClose }: AttachmentLightboxProps) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!attachment || attachment.mimeType !== 'application/pdf') {
      setPdfBlobUrl(null);
      return;
    }
    const url = dataUrlToBlobUrl(attachment.dataUrl);
    setPdfBlobUrl(url);
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [attachment]);

  if (!attachment) return null;

  const isPdf = attachment.mimeType === 'application/pdf';

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = pdfBlobUrl || attachment.dataUrl;
    link.download = attachment.fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/90 flex flex-col no-print"
      role="dialog"
      aria-modal="true"
      aria-label={`ดูเอกสารแนบ ${attachment.fileName}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-2.5 sm:py-3.5 bg-black text-white border-b border-neutral-800">
        <div className="min-w-0 flex-1">
          <p className="text-xs sm:text-sm font-medium truncate">{attachment.fileName}</p>
          <p className="text-[11px] sm:text-xs text-neutral-400 tabular-nums truncate">
            {attachment.mimeType} · {formatBytes(attachment.fileSizeBytes)}
          </p>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {!isPdf && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white cursor-pointer"
                title="ย่อ"
                aria-label="ย่อ"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs tabular-nums w-10 sm:w-12 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white cursor-pointer"
                title="ขยาย"
                aria-label="ขยาย"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white cursor-pointer"
                title="หมุน 90 องศา"
                aria-label="หมุน 90 องศา"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleDownload}
            aria-label="ดาวน์โหลด"
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 min-h-[40px] rounded-lg bg-[#FFCC00] text-black text-xs font-semibold hover:bg-[#F0C000] cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">ดาวน์โหลด</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setRotation(0);
              onClose();
            }}
            aria-label="ปิดหน้าต่าง"
            className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div
        className="flex-1 overflow-auto flex items-center justify-center p-3 sm:p-6"
        onClick={onClose}
      >
        <div
          className="max-w-full max-h-full flex items-center justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          {isPdf ? (
            <div className="w-full max-w-2xl space-y-3">
              <div className="sm:hidden bg-white dark:bg-neutral-900 text-black dark:text-white rounded-xl p-6 text-center space-y-3 border border-neutral-200 dark:border-neutral-800">
                <FileText className="w-10 h-10 mx-auto text-black dark:text-[#FFCC00]" />
                <p className="text-sm font-semibold break-all">{attachment.fileName}</p>
                <p className="text-xs text-[#696969] dark:text-neutral-400">
                  ขนาดไฟล์ {formatBytes(attachment.fileSizeBytes)} · แตะปุ่มด้านล่างเพื่อเปิดหรือดาวน์โหลด PDF บนสมาร์ทโฟน
                </p>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] bg-[#FFCC00] text-black text-sm font-semibold rounded-lg cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>เปิด / ดาวน์โหลดไฟล์ PDF</span>
                </button>
              </div>
              <iframe
                src={pdfBlobUrl || attachment.dataUrl}
                title={attachment.fileName}
                className="hidden sm:block w-[820px] max-w-[90vw] h-[80vh] bg-white rounded-lg"
              />
            </div>
          ) : (
            <img
              src={attachment.dataUrl}
              alt={attachment.fileName}
              referrerPolicy="no-referrer"
              style={{
                transform: `scale(${zoom}) rotate(${rotation}deg)`,
                transition: 'transform 150ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
              className="max-h-[82dvh] max-w-[94vw] sm:max-w-[90vw] object-contain rounded shadow-lg bg-white"
            />
          )}
        </div>
      </div>
    </div>
  );
}
