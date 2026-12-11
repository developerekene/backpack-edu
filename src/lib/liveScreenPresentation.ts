/**
 * Multi-format File Screen-Share Presentation Engine (Images, Videos, PDFs, Slides, Documents).
 * Renders any selected file onto a 1280x720 canvas and captures a 24fps WebRTC MediaStream
 * suitable for direct publishing to LiveKit Track.Source.ScreenShare on mobile & desktop browsers.
 */

export interface FileScreenShareController {
  stream: MediaStream;
  label: string;
  totalPages: number;
  getCurrentPage: () => number;
  goToPage: (pageIndex: number) => Promise<void>;
  cleanup: () => void;
}

const CANVAS_W = 1280;
const CANVAS_H = 720;

const drawContainedMedia = (
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
  srcW: number,
  srcH: number
) => {
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  if (srcW <= 0 || srcH <= 0) return;
  const scale = Math.min(CANVAS_W / srcW, CANVAS_H / srcH);
  const dw = srcW * scale;
  const dh = srcH * scale;
  const dx = (CANVAS_W - dw) / 2;
  const dy = (CANVAS_H - dh) / 2;
  try {
    ctx.drawImage(source, dx, dy, dw, dh);
  } catch {
    /* ignore transient frame draw error */
  }
};

const wrapLines = (
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] => {
  const result: string[] = [];
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  for (const para of paragraphs) {
    if (!para.trim()) {
      result.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let line = '';
    for (const word of words) {
      const testLine = line ? `${line} ${word}` : word;
      if (ctx.measureText(testLine).width > maxWidth && line) {
        result.push(line);
        line = word;
      } else {
        line = testLine;
      }
    }
    if (line) result.push(line);
  }
  return result;
};

const drawTextSlidePage = (
  ctx: CanvasRenderingContext2D,
  fileName: string,
  lines: string[],
  pageIdx: number,
  totalPages: number
) => {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Subtle top accent bar
  ctx.fillStyle = '#0078d4';
  ctx.fillRect(0, 0, CANVAS_W, 8);

  // Header
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(fileName, 56, 56, CANVAS_W - 220);

  ctx.textAlign = 'right';
  ctx.fillText(`Slide ${pageIdx + 1} / ${totalPages}`, CANVAS_W - 56, 56);
  ctx.textAlign = 'left';

  // Divider
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(56, 76);
  ctx.lineTo(CANVAS_W - 56, 76);
  ctx.stroke();

  // Body lines
  ctx.fillStyle = '#f8fafc';
  ctx.font = '400 26px system-ui, -apple-system, sans-serif';
  let y = 128;
  for (const line of lines) {
    if (y > CANVAS_H - 48) break;
    ctx.fillText(line, 56, y, CANVAS_W - 112);
    y += 38;
  }
};

/**
 * Lightweight browser-native ZIP entry reader (supports stored + deflate-raw via DecompressionStream)
 * to extract slide/document text from .pptx and .docx files without extra packages.
 */
async function extractOfficeXmlSlides(file: File): Promise<string[]> {
  try {
    const buf = new Uint8Array(await file.arrayBuffer());
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const decoder = new TextDecoder('utf-8', { fatal: false });
    const xmlDocs: Array<{ name: string; xml: string }> = [];

    // Locate End of Central Directory
    let eocdOffset = -1;
    for (let i = Math.max(0, buf.length - 65557); i <= buf.length - 22; i++) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
      }
    }
    if (eocdOffset < 0) return [];

    const cdSize = view.getUint32(eocdOffset + 12, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    let ptr = cdOffset;
    const cdEnd = Math.min(buf.length, cdOffset + cdSize);

    while (ptr + 46 <= cdEnd && view.getUint32(ptr, true) === 0x02014b50) {
      const compression = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localHeaderOffset = view.getUint32(ptr + 42, true);
      const entryName = decoder.decode(buf.subarray(ptr + 46, ptr + 46 + nameLen));
      ptr += 46 + nameLen + extraLen + commentLen;

      const isTargetXml =
        /^ppt\/slides\/slide\d+\.xml$/i.test(entryName) ||
        /^word\/document\.xml$/i.test(entryName);
      if (!isTargetXml) continue;

      if (localHeaderOffset + 30 > buf.length) continue;
      const localNameLen = view.getUint16(localHeaderOffset + 26, true);
      const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const compressedBytes = buf.subarray(dataStart, dataStart + compSize);

      let rawBytes: Uint8Array | null = null;
      if (compression === 0) {
        rawBytes = compressedBytes;
      } else if (compression === 8 && typeof DecompressionStream !== 'undefined') {
        try {
          const ds = new DecompressionStream('deflate-raw');
          const writer = ds.writable.getWriter();
          void writer.write(new Uint8Array(compressedBytes));
          void writer.close();
          const outBuf = await new Response(ds.readable).arrayBuffer();
          rawBytes = new Uint8Array(outBuf);
        } catch {
          rawBytes = null;
        }
      }

      if (rawBytes) {
        xmlDocs.push({ name: entryName, xml: decoder.decode(rawBytes) });
      }
    }

    xmlDocs.sort((a, b) => {
      const numA = parseInt(a.name.replace(/\D+/g, ''), 10) || 0;
      const numB = parseInt(b.name.replace(/\D+/g, ''), 10) || 0;
      return numA - numB;
    });

    const slides: string[] = [];
    for (const doc of xmlDocs) {
      const textMatches = Array.from(doc.xml.matchAll(/<(?:a:t|w:t)[^>]*>([\s\S]*?)<\/(?:a:t|w:t)>/g))
        .map((m) =>
          m[1]
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .trim()
        )
        .filter(Boolean);
      if (textMatches.length > 0) {
        slides.push(textMatches.join('\n'));
      }
    }
    return slides;
  } catch {
    return [];
  }
}

export async function createFileScreenShareController(
  file: File
): Promise<FileScreenShareController> {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable on this browser.');
  }

  let cleaned = false;
  let timerId: ReturnType<typeof setInterval> | null = null;
  let hiddenVideo: HTMLVideoElement | null = null;
  let objectUrl: string | null = null;
  let currentPage = 0;
  let totalPages = 1;
  let redrawCurrentFrame: () => void = () => {};
  let goToPageImpl: (pageIndex: number) => Promise<void> = async () => {};

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
    if (hiddenVideo) {
      try {
        hiddenVideo.pause();
        hiddenVideo.src = '';
        hiddenVideo.load();
      } catch {
        /* ignore */
      }
      hiddenVideo = null;
    }
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        /* ignore */
      }
      objectUrl = null;
    }
  };

  const lowerName = (file.name || '').toLowerCase();
  const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
  const isVideo = file.type.startsWith('video/');
  const isImage = file.type.startsWith('image/');
  const isOffice =
    lowerName.endsWith('.pptx') ||
    lowerName.endsWith('.docx') ||
    lowerName.endsWith('.ppt') ||
    lowerName.endsWith('.doc');

  if (isVideo) {
    objectUrl = URL.createObjectURL(file);
    hiddenVideo = document.createElement('video');
    hiddenVideo.src = objectUrl;
    hiddenVideo.loop = true;
    hiddenVideo.muted = true;
    hiddenVideo.playsInline = true;
    hiddenVideo.setAttribute('playsinline', 'true');
    hiddenVideo.crossOrigin = 'anonymous';

    await new Promise<void>((resolve, reject) => {
      if (!hiddenVideo) {
        reject(new Error('Video element unavailable'));
        return;
      }
      hiddenVideo.onloadeddata = () => resolve();
      hiddenVideo.onerror = () => reject(new Error('Unable to load selected video for screen sharing.'));
    });

    await hiddenVideo.play().catch(() => {});
    redrawCurrentFrame = () => {
      if (hiddenVideo && hiddenVideo.readyState >= 2) {
        drawContainedMedia(ctx, hiddenVideo, hiddenVideo.videoWidth || CANVAS_W, hiddenVideo.videoHeight || CANVAS_H);
      }
    };
    redrawCurrentFrame();
    timerId = setInterval(redrawCurrentFrame, 42);
  } else if (isImage) {
    objectUrl = URL.createObjectURL(file);
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Unable to load selected image for screen sharing.'));
      img.src = objectUrl!;
    });
    redrawCurrentFrame = () => {
      drawContainedMedia(ctx, img, img.naturalWidth || CANVAS_W, img.naturalHeight || CANVAS_H);
    };
    redrawCurrentFrame();
    timerId = setInterval(redrawCurrentFrame, 250);
  } else if (isPdf) {
    const pdfjsLib = await import('pdfjs-dist');
    const workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
    if (pdfjsLib.GlobalWorkerOptions) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const loadingTask = pdfjsLib.getDocument({ data: bytes });
    const pdfDoc = await loadingTask.promise;
    totalPages = Math.max(1, pdfDoc.numPages);

    const pageRenderCanvas = document.createElement('canvas');
    const pageRenderCtx = pageRenderCanvas.getContext('2d');

    const renderPdfPage = async (pageIdx: number) => {
      const clamped = Math.max(0, Math.min(totalPages - 1, pageIdx));
      currentPage = clamped;
      const page = await pdfDoc.getPage(clamped + 1);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min((CANVAS_W - 24) / baseViewport.width, (CANVAS_H - 24) / baseViewport.height);
      const viewport = page.getViewport({ scale: Math.max(0.5, scale) });
      pageRenderCanvas.width = Math.round(viewport.width);
      pageRenderCanvas.height = Math.round(viewport.height);
      if (pageRenderCtx) {
        pageRenderCtx.fillStyle = '#ffffff';
        pageRenderCtx.fillRect(0, 0, pageRenderCanvas.width, pageRenderCanvas.height);
        await page.render({
          canvasContext: pageRenderCtx,
          viewport,
          canvas: pageRenderCanvas,
        }).promise;
      }
      redrawCurrentFrame = () => {
        drawContainedMedia(ctx, pageRenderCanvas, pageRenderCanvas.width, pageRenderCanvas.height);
      };
      redrawCurrentFrame();
    };

    goToPageImpl = renderPdfPage;
    await renderPdfPage(0);
    timerId = setInterval(() => redrawCurrentFrame(), 250);
  } else {
    // Office slides (.pptx/.docx) or plain text/markdown/csv documents
    let rawSlides: string[] = [];
    if (isOffice) {
      rawSlides = await extractOfficeXmlSlides(file);
    }
    if (rawSlides.length === 0) {
      const textContent = await file.text().catch(() => '');
      if (textContent.trim()) {
        rawSlides = [textContent];
      } else {
        rawSlides = [`Shared File: ${file.name}\n\nReady for presentation (${Math.max(1, Math.round(file.size / 1024))} KB).`];
      }
    }

    ctx.font = '400 26px system-ui, -apple-system, sans-serif';
    const pages: string[][] = [];
    const linesPerPage = 14;
    for (const slideText of rawSlides) {
      const wrapped = wrapLines(ctx, slideText, CANVAS_W - 112);
      if (wrapped.length <= linesPerPage) {
        pages.push(wrapped);
      } else {
        for (let i = 0; i < wrapped.length; i += linesPerPage) {
          pages.push(wrapped.slice(i, i + linesPerPage));
        }
      }
    }
    totalPages = Math.max(1, pages.length);

    const renderTextPage = async (pageIdx: number) => {
      const clamped = Math.max(0, Math.min(totalPages - 1, pageIdx));
      currentPage = clamped;
      redrawCurrentFrame = () => {
        drawTextSlidePage(ctx, file.name, pages[clamped] || [], clamped, totalPages);
      };
      redrawCurrentFrame();
    };

    goToPageImpl = renderTextPage;
    await renderTextPage(0);
    timerId = setInterval(() => redrawCurrentFrame(), 250);
  }

  if (typeof canvas.captureStream !== 'function') {
    cleanup();
    throw new Error('Canvas stream capture is not supported in this browser.');
  }

  const stream = canvas.captureStream(24);
  const track = stream.getVideoTracks()[0];
  if (!track) {
    cleanup();
    throw new Error('Could not create shared screen video track.');
  }
  track.addEventListener('ended', cleanup, { once: true });

  return {
    stream,
    label: file.name || 'Shared File',
    totalPages,
    getCurrentPage: () => currentPage,
    goToPage: goToPageImpl,
    cleanup,
  };
}
