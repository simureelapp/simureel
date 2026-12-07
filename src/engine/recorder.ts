import type { ExportQuality } from '../types/simulation';

export interface RecordingResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  extension: 'mp4' | 'webm';
}

interface SupportedFormat {
  mimeType: string;
  extension: 'mp4' | 'webm';
}

const MIME_CANDIDATES: SupportedFormat[] = [
  { mimeType: 'video/mp4;codecs=avc1.640028,mp4a.40.2', extension: 'mp4' },
  { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
  { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', extension: 'mp4' },
  { mimeType: 'video/mp4', extension: 'mp4' },
  { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
  { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
  { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
  { mimeType: 'video/webm', extension: 'webm' },
];

export function detectBestRecordingFormat(): SupportedFormat {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'video/webm', extension: 'webm' };
  }
  for (const candidate of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }
  return { mimeType: '', extension: 'webm' };
}

export class VideoRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private canvasStream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private activeFormat: SupportedFormat = { mimeType: 'video/webm', extension: 'webm' };
  private stopResolver: ((result: RecordingResult | null) => void) | null = null;

  public get isRecording(): boolean {
    return this.mediaRecorder?.state === 'recording';
  }

  public start(
    canvas: HTMLCanvasElement,
    audioStream: MediaStream | null,
    quality: ExportQuality = '1080p',
    onUnexpectedStop?: (result: RecordingResult | null) => void
  ): SupportedFormat {
    if (this.isRecording) {
      this.abort();
    }

    if (typeof MediaRecorder === 'undefined') {
      throw new Error('MediaRecorder API is not supported in this browser.');
    }

    const format = detectBestRecordingFormat();
    this.activeFormat = format;
    this.chunks = [];

    const canvasStream = canvas.captureStream(60);
    this.canvasStream = canvasStream;

    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    if (audioStream) {
      tracks.push(...audioStream.getAudioTracks());
    }

    const combinedStream = new MediaStream(tracks);

    const isHd = quality === '1080p';
    const options: MediaRecorderOptions = {
      videoBitsPerSecond: isHd ? 12_000_000 : 6_000_000,
      audioBitsPerSecond: isHd ? 256_000 : 192_000,
    };
    if (format.mimeType) {
      options.mimeType = format.mimeType;
    }

    const recorder = new MediaRecorder(combinedStream, options);
    this.mediaRecorder = recorder;

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
      }
    };

    recorder.onstop = () => {
      const mimeType = recorder.mimeType || this.activeFormat.mimeType || 'video/webm';
      const extension: 'mp4' | 'webm' = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(this.chunks, { type: mimeType });
      const timestamp = new Date()
        .toISOString()
        .replace(/[:.]/g, '-')
        .slice(0, 19);
      const filename = `simureel-escape-${timestamp}.${extension}`;

      const result: RecordingResult | null =
        blob.size > 0 ? { blob, filename, mimeType, extension } : null;

      this.cleanupStreams();

      const resolver = this.stopResolver;
      this.stopResolver = null;
      if (resolver) {
        resolver(result);
      } else if (onUnexpectedStop) {
        onUnexpectedStop(result);
      }
    };

    recorder.start(250);
    return format;
  }

  public stop(): Promise<RecordingResult | null> {
    if (!this.mediaRecorder || this.mediaRecorder.state === 'inactive') {
      this.cleanupStreams();
      return Promise.resolve(null);
    }

    return new Promise((resolve) => {
      this.stopResolver = resolve;
      try {
        this.mediaRecorder?.stop();
      } catch {
        this.cleanupStreams();
        this.stopResolver = null;
        resolve(null);
      }
    });
  }

  public abort(): void {
    this.stopResolver = null;
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.onstop = null;
        this.mediaRecorder.stop();
      } catch {
        // ignore
      }
    }
    this.chunks = [];
    this.cleanupStreams();
  }

  private cleanupStreams(): void {
    this.canvasStream?.getTracks().forEach((track) => track.stop());
    this.canvasStream = null;
    this.mediaRecorder = null;
  }
}

export function triggerDownload(result: RecordingResult): void {
  const url = URL.createObjectURL(result.blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = result.filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
