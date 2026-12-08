import { PendingAttachmentDraft, VALIDATION_LIMITS } from '../types/expense';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('ไม่สามารถอ่านไฟล์ได้'));
      }
    };
    reader.onerror = () => reject(new Error('เกิดข้อผิดพลาดระหว่างอ่านไฟล์'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('ไม่สามารถโหลดไฟล์รูปภาพได้'));
    img.src = src;
  });
}

function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

function isHeicFile(file: File): boolean {
  return (
    /image\/hei(c|f)/i.test(file.type) ||
    /\.(heic|heif)$/i.test(file.name)
  );
}

function isImageFile(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i.test(file.name)
  );
}

export async function compressAttachmentFile(file: File): Promise<PendingAttachmentDraft> {
  const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (isPdfFile(file)) {
    const dataUrl = await readFileAsDataUrl(file);
    if (dataUrl.length > VALIDATION_LIMITS.ATTACHMENT_MAX_CHARS) {
      throw new Error(
        `ไฟล์ PDF "${file.name}" มีขนาดใหญ่เกินขีดจำกัด (กรุณาใช้ไฟล์ PDF ไม่เกิน ~320 KB หรือถ่ายรูปเป็นไฟล์ภาพแทน)`
      );
    }
    return {
      id,
      fileName: file.name.slice(0, 180),
      mimeType: 'application/pdf',
      dataUrl,
      fileSizeBytes: dataUrl.length,
    };
  }

  if (!isImageFile(file)) {
    throw new Error(`ไม่รองรับประเภทไฟล์ "${file.name}" กรุณาอัปโหลดรูปภาพ (JPG, PNG, WebP) หรือ PDF`);
  }

  const objectUrl = URL.createObjectURL(file);
  let img: HTMLImageElement;
  try {
    img = await loadImage(objectUrl);
  } catch {
    if (isHeicFile(file)) {
      throw new Error(
        `ไฟล์ "${file.name}" เป็นรูปแบบ HEIC ที่เบราว์เซอร์ไม่รองรับ กรุณาใช้ปุ่ม "ถ่ายรูปใบเสร็จ" หรือบันทึกเป็น JPG ก่อนอัปโหลด`
      );
    }
    throw new Error(`ไม่สามารถอ่านไฟล์รูปภาพ "${file.name}" ได้ กรุณาลองถ่ายรูปใหม่อีกครั้ง`);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  const maxDim = 1400;
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;

  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('ไม่สามารถประมวลผลรูปภาพได้');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.8;
  let compressedDataUrl = canvas.toDataURL('image/jpeg', quality);

  while (compressedDataUrl.length > VALIDATION_LIMITS.ATTACHMENT_MAX_CHARS && quality > 0.35) {
    quality -= 0.12;
    compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
  }

  if (compressedDataUrl.length > VALIDATION_LIMITS.ATTACHMENT_MAX_CHARS) {
    const scale = 0.7;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    compressedDataUrl = canvas.toDataURL('image/jpeg', 0.65);
  }

  if (compressedDataUrl.length > VALIDATION_LIMITS.ATTACHMENT_MAX_CHARS) {
    throw new Error(`ไฟล์ "${file.name}" มีขนาดใหญ่เกินไปหลังการบีบอัด`);
  }

  return {
    id,
    fileName: file.name.slice(0, 180),
    mimeType: 'image/jpeg',
    dataUrl: compressedDataUrl,
    fileSizeBytes: compressedDataUrl.length,
  };
}

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
}

function removeSignatureBackground(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D
): { width: number; height: number; croppedCanvas: HTMLCanvasElement } {
  const w = canvas.width;
  const h = canvas.height;
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;
  const totalPixels = w * h;

  let existingTransparentCount = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 240) existingTransparentCount++;
  }
  const alreadyHasAlpha = existingTransparentCount / Math.max(1, totalPixels) > 0.08;

  if (!alreadyHasAlpha) {
    // Sample outer border pixels to verify light/white paper background
    const borderLums: number[] = [];
    const borderChromas: number[] = [];
    const borderMargin = 3;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (
          x < borderMargin ||
          x >= w - borderMargin ||
          y < borderMargin ||
          y >= h - borderMargin
        ) {
          const idx = (y * w + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          borderLums.push(0.299 * r + 0.587 * g + 0.114 * b);
          borderChromas.push(Math.max(r, g, b) - Math.min(r, g, b));
        }
      }
    }

    borderLums.sort((a, b) => a - b);
    borderChromas.sort((a, b) => a - b);
    const borderMedianLum = borderLums[Math.floor(borderLums.length * 0.5)] ?? 255;
    const bgChroma = Math.min(28, borderChromas[Math.floor(borderChromas.length * 0.5)] ?? 0);

    // Run adaptive background removal when background is light/white/paper (handles uneven phone lighting)
    if (borderMedianLum >= 115) {
      const blockSize = 24;
      const cols = Math.max(1, Math.ceil(w / blockSize));
      const rows = Math.max(1, Math.ceil(h / blockSize));
      const blockCount = cols * rows;

      const rawLum = new Float32Array(blockCount);
      const rawR = new Float32Array(blockCount);
      const rawG = new Float32Array(blockCount);
      const rawB = new Float32Array(blockCount);

      for (let by = 0; by < rows; by++) {
        const y0 = by * blockSize;
        const y1 = Math.min(h, y0 + blockSize);
        for (let bx = 0; bx < cols; bx++) {
          const x0 = bx * blockSize;
          const x1 = Math.min(w, x0 + blockSize);
          const pixels: Array<{ lum: number; r: number; g: number; b: number }> = [];
          for (let y = y0; y < y1; y++) {
            for (let x = x0; x < x1; x++) {
              const idx = (y * w + x) * 4;
              const r = data[idx];
              const g = data[idx + 1];
              const b = data[idx + 2];
              pixels.push({ lum: 0.299 * r + 0.587 * g + 0.114 * b, r, g, b });
            }
          }
          pixels.sort((a, b) => a.lum - b.lum);
          const startIdx = Math.floor(pixels.length * 0.8);
          let sumLum = 0;
          let sumR = 0;
          let sumG = 0;
          let sumB = 0;
          let cnt = 0;
          for (let k = startIdx; k < pixels.length; k++) {
            sumLum += pixels[k].lum;
            sumR += pixels[k].r;
            sumG += pixels[k].g;
            sumB += pixels[k].b;
            cnt++;
          }
          const bi = by * cols + bx;
          rawLum[bi] = cnt > 0 ? sumLum / cnt : borderMedianLum;
          rawR[bi] = cnt > 0 ? sumR / cnt : 255;
          rawG[bi] = cnt > 0 ? sumG / cnt : 255;
          rawB[bi] = cnt > 0 ? sumB / cnt : 255;
        }
      }

      // Smooth block background estimates using 3x3 75th-percentile neighbor pass
      const bgLumGrid = new Float32Array(blockCount);
      const bgRGrid = new Float32Array(blockCount);
      const bgGGrid = new Float32Array(blockCount);
      const bgBGrid = new Float32Array(blockCount);

      for (let by = 0; by < rows; by++) {
        for (let bx = 0; bx < cols; bx++) {
          const neighbors: number[] = [];
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const ny = Math.max(0, Math.min(rows - 1, by + dy));
              const nx = Math.max(0, Math.min(cols - 1, bx + dx));
              neighbors.push(ny * cols + nx);
            }
          }
          neighbors.sort((a, b) => rawLum[a] - rawLum[b]);
          const pickIdx = neighbors[Math.min(neighbors.length - 1, Math.floor(neighbors.length * 0.75))];
          const bi = by * cols + bx;
          bgLumGrid[bi] = rawLum[pickIdx];
          bgRGrid[bi] = rawR[pickIdx];
          bgGGrid[bi] = rawG[pickIdx];
          bgBGrid[bi] = rawB[pickIdx];
        }
      }

      const sampleGrid = (grid: Float32Array, gx: number, gy: number): number => {
        const x0 = Math.max(0, Math.min(cols - 1, Math.floor(gx)));
        const x1 = Math.max(0, Math.min(cols - 1, x0 + 1));
        const y0 = Math.max(0, Math.min(rows - 1, Math.floor(gy)));
        const y1 = Math.max(0, Math.min(rows - 1, y0 + 1));
        const fx = Math.max(0, Math.min(1, gx - x0));
        const fy = Math.max(0, Math.min(1, gy - y0));
        const v00 = grid[y0 * cols + x0];
        const v10 = grid[y0 * cols + x1];
        const v01 = grid[y1 * cols + x0];
        const v11 = grid[y1 * cols + x1];
        const top = v00 + (v10 - v00) * fx;
        const bot = v01 + (v11 - v01) * fx;
        return top + (bot - top) * fy;
      };

      const lowThresh = 24;
      const highThresh = 64;

      for (let y = 0; y < h; y++) {
        const gy = (y + 0.5) / blockSize - 0.5;
        for (let x = 0; x < w; x++) {
          const gx = (x + 0.5) / blockSize - 0.5;
          const idx = (y * w + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];

          const localBgLum = sampleGrid(bgLumGrid, gx, gy);
          const localBgR = sampleGrid(bgRGrid, gx, gy);
          const localBgG = sampleGrid(bgGGrid, gx, gy);
          const localBgB = sampleGrid(bgBGrid, gx, gy);

          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const chroma = Math.max(r, g, b) - Math.min(r, g, b);
          const lumDiff = localBgLum - lum;
          const chromaBoost = Math.max(0, chroma - bgChroma) * 0.45;
          const inkStrength = lumDiff + chromaBoost;

          if (inkStrength <= lowThresh) {
            data[idx + 3] = 0;
          } else if (inkStrength >= highThresh) {
            data[idx + 3] = 255;
          } else {
            const t = (inkStrength - lowThresh) / (highThresh - lowThresh);
            const alpha = clampByte(t * 255);
            const unblendDiv = Math.max(t, 0.28);
            data[idx] = clampByte((r - (1 - t) * localBgR) / unblendDiv);
            data[idx + 1] = clampByte((g - (1 - t) * localBgG) / unblendDiv);
            data[idx + 2] = clampByte((b - (1 - t) * localBgB) / unblendDiv);
            data[idx + 3] = alpha;
          }
        }
      }

      // Despeckle isolated 1px artifacts
      const alphaCopy = new Uint8Array(totalPixels);
      for (let i = 0; i < totalPixels; i++) {
        alphaCopy[i] = data[i * 4 + 3];
      }
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const p = y * w + x;
          if (alphaCopy[p] === 0) continue;
          const hasNeighbor =
            alphaCopy[p - 1] > 0 ||
            alphaCopy[p + 1] > 0 ||
            alphaCopy[p - w] > 0 ||
            alphaCopy[p + w] > 0 ||
            alphaCopy[p - w - 1] > 0 ||
            alphaCopy[p - w + 1] > 0 ||
            alphaCopy[p + w - 1] > 0 ||
            alphaCopy[p + w + 1] > 0;
          if (!hasNeighbor) {
            data[p * 4 + 3] = 0;
          }
        }
      }

      ctx.putImageData(imageData, 0, 0);
    }
  }

  // Tightly auto-crop around non-transparent ink pixels
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  let inkPixels = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = data[(y * w + x) * 4 + 3];
      if (a > 20) {
        inkPixels++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (inkPixels < 10 || maxX < minX || maxY < minY) {
    throw new Error(
      'ไม่พบเส้นลายเซ็นที่ชัดเจนในรูปภาพ กรุณาใช้รูปลายเซ็นที่มีเส้นหมึกชัดบนพื้นหลังสีขาวหรือสีอ่อน'
    );
  }

  const pad = 8;
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropW = Math.min(w - cropX, maxX - minX + 1 + pad * 2);
  const cropH = Math.min(h - cropY, maxY - minY + 1 + pad * 2);

  const croppedCanvas = document.createElement('canvas');
  croppedCanvas.width = cropW;
  croppedCanvas.height = cropH;
  const croppedCtx = croppedCanvas.getContext('2d');
  if (!croppedCtx) {
    throw new Error('ไม่สามารถประมวลผลรูปลายเซ็นได้');
  }
  croppedCtx.clearRect(0, 0, cropW, cropH);
  croppedCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

  return { width: cropW, height: cropH, croppedCanvas };
}

export async function compressSignatureImage(file: File): Promise<string> {
  if (!isImageFile(file) || isPdfFile(file)) {
    throw new Error('กรุณาอัปโหลดไฟล์รูปภาพลายเซ็น (JPG, PNG หรือ WebP)');
  }

  const objectUrl = URL.createObjectURL(file);
  let img: HTMLImageElement;
  try {
    img = await loadImage(objectUrl);
  } catch {
    throw new Error(`ไม่สามารถอ่านไฟล์รูปลายเซ็น "${file.name}" ได้`);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  // Process at slightly higher resolution first so thin pen strokes remain sharp
  const workMaxW = 680;
  const workMaxH = 340;
  let workW = img.naturalWidth || img.width || 400;
  let workH = img.naturalHeight || img.height || 150;
  const workRatio = Math.min(workMaxW / workW, workMaxH / workH, 1);
  workW = Math.max(40, Math.round(workW * workRatio));
  workH = Math.max(20, Math.round(workH * workRatio));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = workW;
  workCanvas.height = workH;
  const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!workCtx) {
    throw new Error('ไม่สามารถประมวลผลรูปลายเซ็นได้');
  }
  workCtx.clearRect(0, 0, workW, workH);
  workCtx.drawImage(img, 0, 0, workW, workH);

  const { width: cropW, height: cropH, croppedCanvas } = removeSignatureBackground(
    workCanvas,
    workCtx
  );

  const renderScaled = (maxW: number, maxH: number): string => {
    const outRatio = Math.min(maxW / cropW, maxH / cropH, 1);
    const outW = Math.max(36, Math.round(cropW * outRatio));
    const outH = Math.max(18, Math.round(cropH * outRatio));
    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) {
      throw new Error('ไม่สามารถประมวลผลรูปลายเซ็นได้');
    }
    outCtx.clearRect(0, 0, outW, outH);
    outCtx.drawImage(croppedCanvas, 0, 0, outW, outH);

    let dataUrl = outCanvas.toDataURL('image/png');
    if (dataUrl.length > VALIDATION_LIMITS.SIGNATURE_MAX_CHARS - 2000) {
      dataUrl = outCanvas.toDataURL('image/webp', 0.85);
    }
    return dataUrl;
  };

  let dataUrl = renderScaled(480, 180);
  if (dataUrl.length > VALIDATION_LIMITS.SIGNATURE_MAX_CHARS - 2000) {
    dataUrl = renderScaled(360, 135);
  }
  if (dataUrl.length > VALIDATION_LIMITS.SIGNATURE_MAX_CHARS - 1000) {
    throw new Error('ไฟล์รูปลายเซ็นมีขนาดใหญ่เกินไป กรุณาใช้ภาพลายเซ็นขนาดเล็กลง');
  }
  return dataUrl;
}

export async function compressAvatarImage(file: File): Promise<string> {
  if (!isImageFile(file) || isPdfFile(file)) {
    throw new Error('กรุณาอัปโหลดไฟล์รูปภาพโปรไฟล์ (JPG, PNG หรือ WebP)');
  }

  const objectUrl = URL.createObjectURL(file);
  let img: HTMLImageElement;
  try {
    img = await loadImage(objectUrl);
  } catch {
    if (isHeicFile(file)) {
      throw new Error('ไฟล์ HEIC ยังไม่รองรับโดยเบราว์เซอร์ กรุณาใช้รูป JPG หรือ PNG');
    }
    throw new Error(`ไม่สามารถอ่านไฟล์รูปภาพ "${file.name}" ได้`);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  const natW = img.naturalWidth || img.width || 256;
  const natH = img.naturalHeight || img.height || 256;
  const cropSide = Math.min(natW, natH);
  const sx = Math.max(0, Math.floor((natW - cropSide) / 2));
  const sy = Math.max(0, Math.floor((natH - cropSide) / 2));

  const targetSize = 256;
  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('ไม่สามารถประมวลผลรูปโปรไฟล์ได้');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetSize, targetSize);
  ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, targetSize, targetSize);

  let quality = 0.88;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length > VALIDATION_LIMITS.AVATAR_MAX_CHARS - 2000 && quality > 0.4) {
    quality -= 0.12;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }

  if (dataUrl.length > VALIDATION_LIMITS.AVATAR_MAX_CHARS - 1000) {
    throw new Error('รูปภาพโปรไฟล์มีขนาดใหญ่เกินไป กรุณาเลือกรูปอื่น');
  }
  return dataUrl;
}
