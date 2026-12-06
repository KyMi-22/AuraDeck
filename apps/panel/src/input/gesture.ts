/**
 * Camera gesture service for the AuraDeck panel (experimental, default off).
 *
 * MediaPipe Tasks Vision loads lazily so the main bundle stays small. All
 * inference happens on this machine: the frame is handed to the local WASM
 * runtime and is never uploaded.
 */
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import { api } from '../lib/api';
import { useApp } from '../store';
import { GestureTracker, type GestureAction, type HandLandmarkPoint } from './gesture-math';

export interface GestureStatus {
  running: boolean;
  message: string;
}

export type GestureStatusListener = (status: GestureStatus) => void;
export type GestureActionListener = (action: GestureAction) => void;

const WASM_PATH = '/mediapipe/wasm';
const MODEL_PATH = '/models/hand_landmarker.task';
const IDLE_MESSAGE = '手势控制未开启';

interface GestureSession {
  video: HTMLVideoElement;
  stream: MediaStream;
  landmarker: HandLandmarker;
  tracker: GestureTracker;
  raf: number;
  lastVideoTime: number;
  onAction?: GestureActionListener;
  onStatus?: GestureStatusListener;
}

let session: GestureSession | null = null;
let status: GestureStatus = { running: false, message: IDLE_MESSAGE };
let statusListener: GestureStatusListener | null = null;
let pendingStream: MediaStream | null = null;
let pendingVideo: HTMLVideoElement | null = null;
// Bumped by stopGesture() so an in-flight startGesture() aborts and cleans up.
let generation = 0;

function emit(next: GestureStatus, listener?: GestureStatusListener | null): GestureStatus {
  status = next;
  const target = listener ?? statusListener;
  try {
    target?.(next);
  } catch {
    /* a broken UI listener must not break the camera loop */
  }
  return next;
}

function cameraErrorMessage(error: unknown): string {
  const name =
    error instanceof DOMException
      ? error.name
      : (error as { name?: unknown } | null | undefined)?.name;
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return '摄像头权限被拒绝，请在浏览器允许后重试';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return '未检测到可用摄像头';
    case 'NotReadableError':
    case 'TrackStartError':
      return '摄像头被其他程序占用，请关闭后重试';
    default:
      return '摄像头启动失败，请检查设备后重试';
  }
}

function releaseCamera(stream: MediaStream | null, video: HTMLVideoElement | null): void {
  if (video) {
    try {
      video.pause();
    } catch {
      /* pause on a detached element is harmless */
    }
    video.srcObject = null;
  }
  if (stream) {
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        /* already stopped */
      }
    }
  }
}

function dispatchAction(action: GestureAction): void {
  const app = useApp.getState();
  if (action === 'swipe-left') {
    app.stepPage(-1);
    return;
  }
  if (action === 'swipe-right') {
    app.stepPage(1);
    return;
  }
  if (action === 'fist') {
    const muted = app.state?.volume?.muted ?? false;
    const next = !muted;
    app.toast(`手势：${next ? '静音' : '恢复声音'}`, 'ok');
    void api.volume(undefined, next).catch((error: unknown) => {
      useApp
        .getState()
        .toast(`手势静音失败：${error instanceof Error ? error.message : String(error)}`, 'danger');
    });
    return;
  }
  // Palm: toggle desktop playback and confirm with a toast (swipes stay quiet).
  app.toast('手势：播放 / 暂停', 'ok');
  void api.media('playpause').catch((error: unknown) => {
    useApp
      .getState()
      .toast(`手势播放控制失败：${error instanceof Error ? error.message : String(error)}`, 'danger');
  });
}

/**
 * Acquire the camera and start hand tracking. Never throws: failures are
 * mapped to a Chinese status message and reported through `onStatus`.
 */
export async function startGesture(
  video: HTMLVideoElement,
  onAction?: GestureActionListener,
  onStatus?: GestureStatusListener,
): Promise<GestureStatus> {
  if (session) {
    statusListener = onStatus ?? statusListener;
    onStatus?.(status);
    return status;
  }
  if (!video) {
    return emit({ running: false, message: '摄像头预览不可用' }, onStatus);
  }
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return emit(
      { running: false, message: '当前浏览器不支持摄像头手势，请使用 Edge 或 Chrome' },
      onStatus,
    );
  }
  if (pendingStream || pendingVideo) {
    // Another start is still initializing; report the last known state.
    return status;
  }

  const token = ++generation;
  statusListener = onStatus ?? null;
  emit({ running: false, message: '正在启动摄像头…' }, onStatus);

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: 'user' },
      audio: false,
    });
  } catch (error) {
    if (token !== generation) return status;
    statusListener = null;
    return emit({ running: false, message: cameraErrorMessage(error) }, onStatus);
  }

  if (token !== generation) {
    releaseCamera(stream, null);
    return status;
  }

  pendingStream = stream;
  pendingVideo = video;

  try {
    video.srcObject = stream;
    video.muted = true;
    await video.play();
  } catch {
    releaseCamera(stream, video);
    pendingStream = null;
    pendingVideo = null;
    if (token !== generation) return status;
    statusListener = null;
    return emit({ running: false, message: '摄像头画面无法播放，请重试' }, onStatus);
  }

  if (token !== generation) {
    releaseCamera(stream, video);
    pendingStream = null;
    pendingVideo = null;
    return status;
  }

  emit({ running: false, message: '正在加载手势模型…' }, onStatus);

  let landmarker: HandLandmarker | null = null;
  try {
    const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
    const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
    const options = {
      runningMode: 'VIDEO' as const,
      numHands: 1,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    };
    try {
      landmarker = await HandLandmarker.createFromOptions(fileset, {
        ...options,
        baseOptions: { modelAssetPath: MODEL_PATH, delegate: 'GPU' },
      });
    } catch {
      // Phones and some VMs have no usable WebGL delegate; the CPU path is slower but works.
      landmarker = await HandLandmarker.createFromOptions(fileset, {
        ...options,
        baseOptions: { modelAssetPath: MODEL_PATH },
      });
    }
  } catch {
    releaseCamera(stream, video);
    pendingStream = null;
    pendingVideo = null;
    if (token !== generation) return status;
    statusListener = null;
    return emit(
      {
        running: false,
        message: '手势模型或 WASM 运行时加载失败，请确认本地资源后重试',
      },
      onStatus,
    );
  }

  if (token !== generation) {
    releaseCamera(stream, video);
    try {
      landmarker.close();
    } catch {
      /* nothing to release */
    }
    pendingStream = null;
    pendingVideo = null;
    return status;
  }

  const active: GestureSession = {
    video,
    stream,
    landmarker,
    tracker: new GestureTracker(),
    raf: 0,
    lastVideoTime: -1,
    onAction,
    onStatus,
  };
  session = active;
  pendingStream = null;
  pendingVideo = null;

  const tick = () => {
    if (session !== active) return;
    try {
      if (video.readyState >= 2 && video.currentTime !== active.lastVideoTime) {
        active.lastVideoTime = video.currentTime;
        const now = performance.now();
        const result = active.landmarker.detectForVideo(video, now);
        const landmarks = result.landmarks[0] as HandLandmarkPoint[] | undefined;
        const action = active.tracker.update(landmarks ?? null, now);
        if (action) {
          dispatchAction(action);
          try {
            active.onAction?.(action);
          } catch {
            /* consumer callbacks are advisory */
          }
        }
      }
    } catch {
      /* drop this frame and keep the loop alive */
    }
    if (session === active) active.raf = requestAnimationFrame(tick);
  };
  active.raf = requestAnimationFrame(tick);

  return emit({ running: true, message: '识别中 · 画面仅在本机处理' }, onStatus);
}

/** Stop camera tracks, cancel the detect loop and release the landmarker. */
export function stopGesture(): GestureStatus {
  generation += 1;

  // Abort a startGesture() that is still awaiting the camera or the model.
  if (pendingStream) {
    releaseCamera(pendingStream, pendingVideo);
    pendingStream = null;
    pendingVideo = null;
  } else if (pendingVideo) {
    releaseCamera(null, pendingVideo);
    pendingVideo = null;
  }

  const active = session;
  session = null;
  if (active) {
    cancelAnimationFrame(active.raf);
    try {
      active.landmarker.close();
    } catch {
      /* already closed */
    }
    releaseCamera(active.stream, active.video);
    active.tracker.reset();
    const listener = active.onStatus ?? statusListener;
    statusListener = null;
    return emit({ running: false, message: '手势控制已关闭' }, listener);
  }

  statusListener = null;
  status = { running: false, message: '手势控制已关闭' };
  return status;
}

/** Current status, for late-mounting UI. */
export function getGestureStatus(): GestureStatus {
  return status;
}