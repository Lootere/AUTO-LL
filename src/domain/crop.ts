export type CropAspectRatio = '3:4' | '1:1' | '4:3';

export function getAspectRatioValue(ratio: CropAspectRatio): number {
  switch (ratio) {
    case '3:4':
      return 3 / 4;
    case '1:1':
      return 1;
    case '4:3':
      return 4 / 3;
  }
}

export function getOutputDimensions(
  ratio: CropAspectRatio,
  baseSize = 480
): { width: number; height: number } {
  switch (ratio) {
    case '3:4':
      return { width: Math.round(baseSize * 0.75), height: baseSize };
    case '1:1':
      return { width: baseSize, height: baseSize };
    case '4:3':
      return { width: baseSize, height: Math.round(baseSize * 0.75) };
  }
}

export function clampOffset(
  offset: number,
  drawnSpan: number,
  cropSpan: number
): number {
  const maxShift = Math.max(0, (drawnSpan - cropSpan) / 2);
  return Math.max(-maxShift, Math.min(maxShift, offset));
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const base64 = dataUrl.slice(commaIdx + 1);
  return Math.ceil((base64.length * 3) / 4);
}
