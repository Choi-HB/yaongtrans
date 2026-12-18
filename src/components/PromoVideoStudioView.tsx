import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Upload,
  Download,
  Image as ImageIcon,
  Film,
  Layers,
  Check,
  AlertCircle,
  Undo2,
  X,
  Volume2,
} from 'lucide-react';
import { CAT_VOCAL_DATABASE, getPatternById } from '../data/catVocalDatabase';
import { fetchPatternAudioBlob, playPatternPreview } from '../utils/audioAnalyzer';
import { getInitialLanguage, translate, useI18n } from '../i18n';

function tt(key: string, params?: Record<string, string | number>): string {
  return translate(getInitialLanguage(), key, params);
}

interface PromoScene {
  id: string;
  index: number;
  stepLabel: string;
  durationSec: number;
  headline: string;
  subline: string;
  defaultImageUrl: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  isCustom: boolean;
  baseZoom: number;
  soundPatternId: string;
}

const INITIAL_SCENES: PromoScene[] = [
  {
    id: '01_hook',
    index: 1,
    stepLabel: '01. 후킹',
    durationSec: 3,
    headline: '우리 고양이, 지금 대체 무슨 말 하는 걸까?',
    subline: '집사만 바라보며 우는 속마음이 궁금할 때',
    defaultImageUrl: '/src/assets/images/promo_scene_1_hook_1796215970782.jpg',
    mediaUrl: '/src/assets/images/promo_scene_1_hook_1796215970782.jpg',
    mediaType: 'image',
    isCustom: false,
    baseZoom: 1.12,
    soundPatternId: 'greeting_chirrup',
  },
  {
    id: '02_record',
    index: 2,
    stepLabel: '02. 음향 측정',
    durationSec: 7,
    headline: '단순 번역 대신 소리의 특징부터 측정합니다',
    subline: '울음 길이 · 반복 횟수 · 음높이 변화를 실시간 분석',
    defaultImageUrl: '/src/assets/images/promo_scene_2_record_1796215970236.jpg',
    mediaUrl: '/src/assets/images/promo_scene_2_record_1796215970236.jpg',
    mediaType: 'image',
    isCustom: false,
    baseZoom: 1.04,
    soundPatternId: 'food_solicitation',
  },
  {
    id: '03_analysis',
    index: 3,
    stepLabel: '03. 종합 통역',
    durationSec: 10,
    headline: '감정 신호와 상황 해석, 집사 조언까지 한눈에',
    subline: '관심 요구 · 불안 신호 · 보호자 확인 사항을 구분해 안내',
    defaultImageUrl: '/src/assets/images/promo_scene_3_analysis_1796215970740.jpg',
    mediaUrl: '/src/assets/images/promo_scene_3_analysis_1796215970740.jpg',
    mediaType: 'image',
    isCustom: false,
    baseZoom: 1.04,
    soundPatternId: '',
  },
  {
    id: '04_profile',
    index: 4,
    stepLabel: '04. 프로필 · 일지',
    durationSec: 6,
    headline: '우리 집 고양이마다 다른 평소 기준과 기록',
    subline: '다묘 가정 프로필부터 시간대별 울음 빈도 비교까지',
    defaultImageUrl: '/src/assets/images/promo_scene_4_profile_1796215971899.jpg',
    mediaUrl: '/src/assets/images/promo_scene_4_profile_1796215971899.jpg',
    mediaType: 'image',
    isCustom: false,
    baseZoom: 1.04,
    soundPatternId: 'content_purr',
  },
  {
    id: '05_cta',
    index: 5,
    stepLabel: '05. 무료 체험',
    durationSec: 4,
    headline: '설치 없이 바로 쓰는 무료 고양이 소리 통역',
    subline: '지금 yaongtrans.pages.dev 에서 확인해 보세요',
    defaultImageUrl: '/src/assets/images/promo_scene_5_cta_1796215972042.jpg',
    mediaUrl: '/src/assets/images/promo_scene_5_cta_1796215972042.jpg',
    mediaType: 'image',
    isCustom: false,
    baseZoom: 1.04,
    soundPatternId: '',
  },
];

function wrapKoreanLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      // Break overly long single token character-by-character if needed
      if (ctx.measureText(word).width > maxWidth) {
        let partial = '';
        for (const ch of word) {
          if (ctx.measureText(partial + ch).width <= maxWidth) {
            partial += ch;
          } else {
            if (partial) lines.push(partial);
            partial = ch;
          }
        }
        current = partial;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawMediaCover(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLVideoElement,
  srcW: number,
  srcH: number,
  canvasW: number,
  canvasH: number,
  zoom: number
) {
  if (!srcW || !srcH) return;
  const baseScale = Math.max(canvasW / srcW, canvasH / srcH) * zoom;
  const drawW = srcW * baseScale;
  const drawH = srcH * baseScale;
  const dx = (canvasW - drawW) / 2;
  const dy = (canvasH - drawH) / 2;
  ctx.drawImage(source, dx, dy, drawW, drawH);
}

function drawPromoOverlay(
  ctx: CanvasRenderingContext2D,
  scene: PromoScene,
  canvasW: number,
  canvasH: number,
  sceneProgress: number,
  totalProgress: number,
  brandLabel: string
) {
  const padX = Math.round(canvasW * 0.075);
  const maxTextW = canvasW - padX * 2;

  // Top subtle scrim
  const topGrad = ctx.createLinearGradient(0, 0, 0, canvasH * 0.22);
  topGrad.addColorStop(0, 'rgba(44, 31, 26, 0.72)');
  topGrad.addColorStop(1, 'rgba(44, 31, 26, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, canvasW, canvasH * 0.22);

  // Top brand & scene counter
  const topY = Math.round(canvasH * 0.055);
  ctx.font = `700 ${Math.round(canvasW * 0.036)}px "Noto Sans KR", "Outfit", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'top';
  ctx.fillText(brandLabel, padX, topY);

  const counterText = `${String(scene.index).padStart(2, '0')} / 05`;
  ctx.font = `600 ${Math.round(canvasW * 0.03)}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#FCE8DB';
  const counterW = ctx.measureText(counterText).width;
  ctx.fillText(counterText, canvasW - padX - counterW, topY + 2);

  // Bottom scrim for high contrast text
  const bottomGrad = ctx.createLinearGradient(0, canvasH * 0.48, 0, canvasH);
  bottomGrad.addColorStop(0, 'rgba(44, 31, 26, 0)');
  bottomGrad.addColorStop(0.45, 'rgba(44, 31, 26, 0.65)');
  bottomGrad.addColorStop(1, 'rgba(44, 31, 26, 0.92)');
  ctx.fillStyle = bottomGrad;
  ctx.fillRect(0, canvasH * 0.48, canvasW, canvasH * 0.52);

  // Measure headline & subline bottom-up
  const headlineSize = Math.round(canvasW * 0.058);
  const headlineLineHeight = Math.round(headlineSize * 1.32);
  const sublineSize = Math.round(canvasW * 0.034);
  const sublineLineHeight = Math.round(sublineSize * 1.42);

  ctx.font = `700 ${headlineSize}px "Noto Sans KR", sans-serif`;
  const headlineLines = wrapKoreanLines(ctx, scene.headline, maxTextW);

  ctx.font = `400 ${sublineSize}px "Noto Sans KR", sans-serif`;
  const sublineLines = wrapKoreanLines(ctx, scene.subline, maxTextW);

  const footerY = Math.round(canvasH * 0.935);
  const sublineStartY = footerY - Math.round(canvasH * 0.028) - sublineLines.length * sublineLineHeight;
  const headlineStartY = sublineStartY - Math.round(canvasH * 0.018) - headlineLines.length * headlineLineHeight;
  const stepY = headlineStartY - Math.round(canvasH * 0.038);

  // Step label
  ctx.font = `600 ${Math.round(canvasW * 0.03)}px "Noto Sans KR", sans-serif`;
  ctx.fillStyle = '#F2C9B2';
  ctx.fillText(scene.stepLabel, padX, stepY);

  // Headline
  ctx.font = `700 ${headlineSize}px "Noto Sans KR", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  headlineLines.forEach((line, i) => {
    ctx.fillText(line, padX, headlineStartY + i * headlineLineHeight);
  });

  // Subline
  ctx.font = `400 ${sublineSize}px "Noto Sans KR", sans-serif`;
  ctx.fillStyle = '#F3E8DF';
  sublineLines.forEach((line, i) => {
    ctx.fillText(line, padX, sublineStartY + i * sublineLineHeight);
  });

  // Domain + Progress track
  ctx.font = `500 ${Math.round(canvasW * 0.026)}px "JetBrains Mono", "Noto Sans KR", monospace`;
  ctx.fillStyle = '#D9C8BA';
  ctx.fillText('yaongtrans.pages.dev', padX, footerY);

  const durText = `${scene.durationSec}s`;
  const durW = ctx.measureText(durText).width;
  ctx.fillText(durText, canvasW - padX - durW, footerY);

  const barY = Math.round(canvasH * 0.972);
  const barH = Math.max(4, Math.round(canvasH * 0.0045));
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  drawRoundedRect(ctx, padX, barY, maxTextW, barH, barH / 2);
  ctx.fill();

  const fillW = Math.max(barH, Math.round(maxTextW * Math.max(0.02, Math.min(1, totalProgress))));
  ctx.fillStyle = '#D97757';
  drawRoundedRect(ctx, padX, barY, fillW, barH, barH / 2);
  ctx.fill();

  // Subtle scene transition progress accent at top under header
  if (sceneProgress >= 0) {
    const miniY = topY + Math.round(canvasW * 0.052);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    drawRoundedRect(ctx, padX, miniY, Math.round(canvasW * 0.22), 3, 1.5);
    ctx.fill();
    ctx.fillStyle = '#F2C9B2';
    drawRoundedRect(
      ctx,
      padX,
      miniY,
      Math.max(4, Math.round(canvasW * 0.22 * Math.min(1, sceneProgress))),
      3,
      1.5
    );
    ctx.fill();
  }
}

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(tt('이미지를 불러올 수 없습니다.')));
    img.src = url;
  });
}

function loadVideoElement(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.playsInline = true;
    video.loop = true;
    video.preload = 'auto';
    const onReady = () => {
      cleanup();
      resolve(video);
    };
    const onErr = () => {
      cleanup();
      reject(new Error(tt('영상 파일을 읽을 수 없습니다.')));
    };
    const cleanup = () => {
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('error', onErr);
    };
    video.addEventListener('loadeddata', onReady);
    video.addEventListener('error', onErr);
    video.src = url;
    video.load();
  });
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export const PromoVideoStudioView: React.FC = () => {
  const { t } = useI18n();
  const [scenes, setScenes] = useState<PromoScene[]>(() =>
    INITIAL_SCENES.map((scene) => ({
      ...scene,
      stepLabel: t(scene.stepLabel),
      headline: t(scene.headline),
      subline: t(scene.subline),
    }))
  );
  const [activeIdx, setActiveIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [sceneElapsed, setSceneElapsed] = useState(0);
  const [includeOverlay, setIncludeOverlay] = useState(true);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportProgress, setExportProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const objectUrlsRef = useRef<Set<string>>(new Set());
  const fileInputsRef = useRef<Record<string, HTMLInputElement | null>>({});
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const exportAbortRef = useRef(false);

  const totalDurationSec = useMemo(
    () => scenes.reduce((sum, s) => sum + s.durationSec, 0),
    [scenes]
  );

  const elapsedTotalSec = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < activeIdx; i++) {
      sum += scenes[i].durationSec;
    }
    return sum + sceneElapsed;
  }, [scenes, activeIdx, sceneElapsed]);

  const activeScene = scenes[activeIdx] || scenes[0];

  useEffect(() => {
    return () => {
      exportAbortRef.current = true;
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
      objectUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      objectUrlsRef.current.clear();
    };
  }, []);

  // Playback loop across the 5 split cuts
  useEffect(() => {
    if (!isPlaying) return;
    let lastTs = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      setSceneElapsed((prev) => {
        const next = prev + dt;
        const currScene = scenes[activeIdx];
        if (!currScene) return 0;
        if (next >= currScene.durationSec) {
          if (activeIdx < scenes.length - 1) {
            setActiveIdx((i) => Math.min(scenes.length - 1, i + 1));
            return 0;
          } else {
            setIsPlaying(false);
            return currScene.durationSec;
          }
        }
        return next;
      });
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, activeIdx, scenes]);

  // Keep preview <video> and situational MP3 audio synced when switching scenes
  useEffect(() => {
    const vid = previewVideoRef.current;
    if (vid && activeScene.mediaType === 'video') {
      vid.currentTime = 0;
      if (isPlaying) {
        void vid.play().catch(() => {});
      } else {
        vid.pause();
      }
    }

    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }

    if (isPlaying && activeScene.soundPatternId) {
      const pattern = getPatternById(activeScene.soundPatternId);
      void playPatternPreview(pattern)
        .then((audio) => {
          previewAudioRef.current = audio;
        })
        .catch(() => {});
    }
  }, [activeIdx, activeScene.mediaType, activeScene.mediaUrl, activeScene.soundPatternId, isPlaying]);

  function showSuccess(msg: string) {
    setSuccessMsg(msg);
    window.setTimeout(() => {
      setSuccessMsg((curr) => (curr === msg ? null : curr));
    }, 3500);
  }

  function handleSelectScene(idx: number) {
    setIsPlaying(false);
    setActiveIdx(idx);
    setSceneElapsed(0);
  }

  function handleTogglePlay() {
    if (
      !isPlaying &&
      activeIdx === scenes.length - 1 &&
      sceneElapsed >= activeScene.durationSec - 0.05
    ) {
      setActiveIdx(0);
      setSceneElapsed(0);
    }
    setIsPlaying((prev) => !prev);
  }

  function handleResetPlay() {
    setIsPlaying(false);
    setActiveIdx(0);
    setSceneElapsed(0);
  }

  function handleSceneMediaUpload(sceneId: string, file: File | undefined) {
    if (!file) return;
    setErrorMsg(null);
    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) {
      setErrorMsg(t('이미지(JPG/PNG/WebP) 또는 영상(MP4/WebM/MOV) 파일만 업로드할 수 있습니다.'));
      return;
    }
    if (file.size > 60 * 1024 * 1024) {
      setErrorMsg(t('파일 크기는 60MB 이하만 사용할 수 있습니다.'));
      return;
    }

    const nextUrl = URL.createObjectURL(file);
    objectUrlsRef.current.add(nextUrl);

    setScenes((prev) =>
      prev.map((s) => {
        if (s.id !== sceneId) return s;
        if (s.isCustom && s.mediaUrl.startsWith('blob:')) {
          URL.revokeObjectURL(s.mediaUrl);
          objectUrlsRef.current.delete(s.mediaUrl);
        }
        return {
          ...s,
          mediaUrl: nextUrl,
          mediaType: isVideo ? 'video' : 'image',
          isCustom: true,
          baseZoom: 1.0,
        };
      })
    );
    showSuccess(t('선택한 컷의 미디어가 교체되었습니다.'));
  }

  function handleRestoreDefaultMedia(sceneId: string) {
    setScenes((prev) =>
      prev.map((s) => {
        if (s.id !== sceneId) return s;
        if (s.isCustom && s.mediaUrl.startsWith('blob:')) {
          URL.revokeObjectURL(s.mediaUrl);
          objectUrlsRef.current.delete(s.mediaUrl);
        }
        return {
          ...s,
          mediaUrl: s.defaultImageUrl,
          mediaType: 'image',
          isCustom: false,
          baseZoom: s.index === 1 ? 1.12 : 1.04,
        };
      })
    );
    showSuccess(t('기본 제공 이미지로 복원되었습니다.'));
  }

  function updateSceneField(
    sceneId: string,
    patch: Partial<Pick<PromoScene, 'headline' | 'subline' | 'durationSec' | 'soundPatternId'>>
  ) {
    setScenes((prev) => prev.map((s) => (s.id === sceneId ? { ...s, ...patch } : s)));
  }

  async function renderSceneToPngBlob(scene: PromoScene): Promise<Blob> {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error(t('캔버스를 초기화할 수 없습니다.'));

    ctx.fillStyle = '#2C1F1A';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (scene.mediaType === 'video') {
      const video = await loadVideoElement(scene.mediaUrl);
      video.currentTime = Math.min(0.5, video.duration || 0);
      await new Promise<void>((res) => {
        const onSeeked = () => {
          video.removeEventListener('seeked', onSeeked);
          res();
        };
        video.addEventListener('seeked', onSeeked);
        window.setTimeout(res, 400);
      });
      drawMediaCover(
        ctx,
        video,
        video.videoWidth || 1080,
        video.videoHeight || 1920,
        canvas.width,
        canvas.height,
        scene.baseZoom
      );
    } else {
      const img = await loadImageElement(scene.mediaUrl);
      drawMediaCover(
        ctx,
        img,
        img.naturalWidth || 1080,
        img.naturalHeight || 1920,
        canvas.width,
        canvas.height,
        scene.baseZoom
      );
    }

    if (includeOverlay) {
      drawPromoOverlay(ctx, scene, canvas.width, canvas.height, 0.5, scene.index / 5, t('야옹번역실'));
    }

    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error(t('PNG 이미지 생성에 실패했습니다.')));
        },
        'image/png',
        0.95
      );
    });
  }

  async function exportSingleImage(scene: PromoScene) {
    setErrorMsg(null);
    try {
      setExportStatus(t('{index}번 컷 PNG 생성 중...', { index: scene.index }));
      setExportProgress(50);
      const blob = await renderSceneToPngBlob(scene);
      triggerDownload(blob, `yaong_promo_${scene.id}.png`);
      showSuccess(t('{index}번 컷 이미지를 저장했습니다.', { index: scene.index }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('이미지 저장 중 오류가 발생했습니다.'));
    } finally {
      setExportStatus(null);
      setExportProgress(0);
    }
  }

  async function exportAllImages() {
    setErrorMsg(null);
    exportAbortRef.current = false;
    try {
      for (let i = 0; i < scenes.length; i++) {
        if (exportAbortRef.current) return;
        const scene = scenes[i];
        setExportStatus(t('분할 이미지 저장 중 ({current}/5)...', { current: i + 1 }));
        setExportProgress(Math.round(((i + 0.5) / scenes.length) * 100));
        const blob = await renderSceneToPngBlob(scene);
        triggerDownload(blob, `yaong_promo_${scene.id}.png`);
        await new Promise((r) => setTimeout(r, 260));
      }
      showSuccess(t('5개 분할 홍보 이미지(PNG)를 모두 저장했습니다.'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('이미지 일괄 저장 중 오류가 발생했습니다.'));
    } finally {
      setExportStatus(null);
      setExportProgress(0);
    }
  }

  async function recordScenesToWebmBlob(
    targetScenes: PromoScene[],
    progressPrefix: string,
    onProgressRange: [number, number]
  ): Promise<Blob> {
    if (typeof MediaRecorder === 'undefined') {
      throw new Error(t('이 브라우저에서는 WebM 영상 내보내기를 지원하지 않습니다.'));
    }

    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 1280;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error(t('영상 캔버스를 초기화할 수 없습니다.'));

    // Preload media elements for target scenes
    const loadedAssets = await Promise.all(
      targetScenes.map(async (scene) => {
        if (scene.mediaType === 'video') {
          const video = await loadVideoElement(scene.mediaUrl);
          return { type: 'video' as const, el: video };
        }
        const img = await loadImageElement(scene.mediaUrl);
        return { type: 'image' as const, el: img };
      })
    );

    const canvasStream = canvas.captureStream(30);
    let mixAudioCtx: AudioContext | null = null;
    const audioBuffers = new Map<string, AudioBuffer>();

    const hasSound = targetScenes.some((s) => Boolean(s.soundPatternId));
    if (hasSound) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        mixAudioCtx = new AudioCtx();
        if (mixAudioCtx.state === 'suspended') {
          await mixAudioCtx.resume();
        }
        for (const s of targetScenes) {
          if (!s.soundPatternId || audioBuffers.has(s.soundPatternId)) continue;
          const pattern = getPatternById(s.soundPatternId);
          const audioBlob = await fetchPatternAudioBlob(pattern);
          const ab = await audioBlob.arrayBuffer();
          const decoded = await mixAudioCtx.decodeAudioData(ab);
          audioBuffers.set(s.soundPatternId, decoded);
        }
      } catch {
        // Proceed with silent video if browser audio mixing fails
      }
    }

    const audioDest = mixAudioCtx ? mixAudioCtx.createMediaStreamDestination() : null;
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    if (audioDest) {
      tracks.push(...audioDest.stream.getAudioTracks());
    }
    const stream = new MediaStream(tracks);

    const mimeCandidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ];
    const mimeType =
      mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_500_000 })
      : new MediaRecorder(stream);

    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    const stoppedPromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        if (chunks.length === 0) {
          reject(new Error(t('영상 데이터가 생성되지 않았습니다.')));
          return;
        }
        resolve(new Blob(chunks, { type: recorder.mimeType || 'video/webm' }));
      };
      recorder.onerror = () => reject(new Error(t('영상 인코딩 중 오류가 발생했습니다.')));
    });

    const totalMs = targetScenes.reduce((acc, s) => acc + s.durationSec * 1000, 0);
    recorder.start(200);

    try {
      let elapsedBeforeMs = 0;
      for (let i = 0; i < targetScenes.length; i++) {
        if (exportAbortRef.current) {
          recorder.stop();
          throw new Error(t('영상 내보내기가 취소되었습니다.'));
        }

        const scene = targetScenes[i];
        const asset = loadedAssets[i];
        const sceneDurationMs = scene.durationSec * 1000;

        if (asset.type === 'video') {
          asset.el.currentTime = 0;
          await asset.el.play().catch(() => {});
        }

        if (mixAudioCtx && audioDest && scene.soundPatternId) {
          const buf = audioBuffers.get(scene.soundPatternId);
          if (buf) {
            const src = mixAudioCtx.createBufferSource();
            src.buffer = buf;
            const gain = mixAudioCtx.createGain();
            gain.gain.value = 0.8;
            src.connect(gain);
            gain.connect(audioDest);
            src.start(mixAudioCtx.currentTime + 0.05);
          }
        }

        const startPerf = performance.now();
        await new Promise<void>((resolveScene) => {
          const drawFrame = () => {
            if (exportAbortRef.current) {
              resolveScene();
              return;
            }
            const sceneElapsedMs = performance.now() - startPerf;
            const sceneFrac = Math.min(1, sceneElapsedMs / sceneDurationMs);
            const overallFrac = Math.min(1, (elapsedBeforeMs + sceneElapsedMs) / totalMs);

            const [pStart, pEnd] = onProgressRange;
            setExportStatus(`${progressPrefix} (${Math.round(overallFrac * 100)}%)`);
            setExportProgress(Math.round(pStart + overallFrac * (pEnd - pStart)));

            ctx.fillStyle = '#2C1F1A';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            if (asset.type === 'video') {
              drawMediaCover(
                ctx,
                asset.el,
                asset.el.videoWidth || 720,
                asset.el.videoHeight || 1280,
                canvas.width,
                canvas.height,
                scene.baseZoom
              );
            } else {
              const zoom = scene.baseZoom + sceneFrac * 0.06;
              drawMediaCover(
                ctx,
                asset.el,
                asset.el.naturalWidth || 720,
                asset.el.naturalHeight || 1280,
                canvas.width,
                canvas.height,
                zoom
              );
            }

            if (includeOverlay) {
              drawPromoOverlay(
                ctx,
                scene,
                canvas.width,
                canvas.height,
                sceneFrac,
                targetScenes.length === 1 ? sceneFrac : overallFrac,
                t('야옹번역실')
              );
            }

            if (sceneElapsedMs >= sceneDurationMs) {
              resolveScene();
            } else {
              window.setTimeout(drawFrame, 33);
            }
          };
          drawFrame();
        });

        if (asset.type === 'video') {
          asset.el.pause();
        }
        elapsedBeforeMs += sceneDurationMs;
      }

      recorder.stop();
      return await stoppedPromise;
    } finally {
      stream.getTracks().forEach((t) => t.stop());
      if (mixAudioCtx && mixAudioCtx.state !== 'closed') {
        void mixAudioCtx.close();
      }
    }
  }

  async function exportSingleVideo(scene: PromoScene) {
    setErrorMsg(null);
    exportAbortRef.current = false;
    setIsPlaying(false);
    try {
      const blob = await recordScenesToWebmBlob(
        [scene],
        t('{index}번 컷 영상 렌더링', { index: scene.index }),
        [0, 100]
      );
      triggerDownload(blob, `yaong_promo_${scene.id}.webm`);
      showSuccess(t('{index}번 컷 영상(.webm)을 저장했습니다.', { index: scene.index }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('영상 저장 중 오류가 발생했습니다.'));
    } finally {
      setExportStatus(null);
      setExportProgress(0);
    }
  }

  async function exportAllSplitVideos() {
    setErrorMsg(null);
    exportAbortRef.current = false;
    setIsPlaying(false);
    try {
      for (let i = 0; i < scenes.length; i++) {
        if (exportAbortRef.current) return;
        const scene = scenes[i];
        const pStart = Math.round((i / scenes.length) * 100);
        const pEnd = Math.round(((i + 1) / scenes.length) * 100);
        const blob = await recordScenesToWebmBlob(
          [scene],
          t('5개 분할 영상 생성 중 ({current}/5)', { current: i + 1 }),
          [pStart, pEnd]
        );
        triggerDownload(blob, `yaong_promo_${scene.id}.webm`);
        await new Promise((r) => setTimeout(r, 260));
      }
      showSuccess(t('5개 분할 홍보 영상(.webm)을 모두 저장했습니다.'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('분할 영상 생성 중 오류가 발생했습니다.'));
    } finally {
      setExportStatus(null);
      setExportProgress(0);
    }
  }

  async function exportCombinedVideo() {
    setErrorMsg(null);
    exportAbortRef.current = false;
    setIsPlaying(false);
    try {
      const blob = await recordScenesToWebmBlob(
        scenes,
        t('전체 {sec}초 합본 영상 생성 중', { sec: totalDurationSec }),
        [0, 100]
      );
      triggerDownload(blob, `yaong_promo_full_${totalDurationSec}s.webm`);
      showSuccess(t('전체 {sec}초 5컷 합본 영상(.webm)을 저장했습니다.', { sec: totalDurationSec }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('합본 영상 생성 중 오류가 발생했습니다.'));
    } finally {
      setExportStatus(null);
      setExportProgress(0);
    }
  }

  const isExporting = exportStatus !== null;

  return (
    <div className="space-y-8">
      {/* Header Summary + Batch Actions */}
      <section className="bg-white border border-[#EADFD4] rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E5C54]">
            <span>{t('홍보 미디어 제작')}</span>
            <span aria-hidden="true">·</span>
            <span>{t('9:16 쇼츠 · 릴스 · 틱톡 규격')}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">{t('총 {sec}초 (5컷 분할)', { sec: totalDurationSec })}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#3D2E28] leading-tight text-balance">
            {t('5컷 분할 홍보 이미지 · 영상 스튜디오')}
          </h1>
          <p className="text-sm text-[#6E5C54] leading-relaxed">
            {t('야옹번역실 홍보 영상을 5개 장면(후킹 · 음향 측정 · 종합 통역 · 프로필 · 무료 체험)으로 나누어 각 컷에 이미지나 영상을 넣고, 5개의 이미지·개별 영상 또는 1개의 합본 영상으로 바로 내보낼 수 있습니다.')}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isExporting}
            onClick={() => void exportAllImages()}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FDF9F5] hover:bg-[#F7EFE7] border border-[#EADFD4] text-[#3D2E28] font-medium text-xs inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <ImageIcon className="w-4 h-4 text-[#D97757]" />
            {t('5개 분할 이미지 일괄 저장 (.png)')}
          </button>
          <button
            type="button"
            disabled={isExporting}
            onClick={() => void exportAllSplitVideos()}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FDF9F5] hover:bg-[#F7EFE7] border border-[#EADFD4] text-[#3D2E28] font-medium text-xs inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <Layers className="w-4 h-4 text-[#D97757]" />
            {t('5개 분할 영상 일괄 저장 (.webm)')}
          </button>
          <button
            type="button"
            disabled={isExporting}
            onClick={() => void exportCombinedVideo()}
            className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white font-semibold text-xs inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <Film className="w-4 h-4" />
            {t('전체 {sec}초 합본 영상 저장 (.webm)', { sec: totalDurationSec })}
          </button>
        </div>
      </section>

      {isExporting && (
        <div
          role="status"
          className="bg-white border border-[#EADFD4] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex-1 space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-[#3D2E28]">
              <span>{exportStatus}</span>
              <span className="font-mono-tabular text-[#D97757]">{exportProgress}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#EADFD4] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#D97757] transition-all duration-200"
                style={{ width: `${exportProgress}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              exportAbortRef.current = true;
            }}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-[#EADFD4] bg-[#FDF9F5] hover:bg-[#F7EFE7] text-xs font-medium text-[#3D2E28] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            {t('중단')}
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-[#F9E2E2] border border-[#EAC0C0] text-[#632222] text-sm flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="p-4 rounded-2xl bg-[#E1F3EC] border border-[#BBDCD0] text-[#1E5641] text-sm flex items-center gap-2.5"
        >
          <Check className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Main Split Workspace: Left 9:16 Player Preview + Right 5 Split Cuts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Sticky 9:16 Vertical Video Preview */}
        <div className="lg:col-span-5 bg-white border border-[#EADFD4] rounded-3xl p-6 space-y-5 lg:sticky lg:top-24">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#3D2E28]">{t('9:16 통합 미리보기')}</h2>
            <button
              type="button"
              onClick={() => setIncludeOverlay((prev) => !prev)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                includeOverlay
                  ? 'bg-[#FCE8DB] border-[#F2C9B2] text-[#6E3524]'
                  : 'bg-[#FDF9F5] border-[#EADFD4] text-[#6E5C54]'
              }`}
            >
              {includeOverlay ? t('자막·브랜딩 포함') : t('원본 화면만')}
            </button>
          </div>

          {/* 9:16 Frame */}
          <div className="relative mx-auto w-full max-w-[300px] aspect-[9/16] rounded-2xl overflow-hidden bg-[#2C1F1A] border border-[#EADFD4]">
            {activeScene.mediaType === 'video' ? (
              <video
                ref={previewVideoRef}
                src={activeScene.mediaUrl}
                muted
                loop
                playsInline
                className="w-full h-full object-cover"
              />
            ) : (
              <img
                src={activeScene.mediaUrl}
                alt={activeScene.headline}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover transition-transform duration-300"
                style={{
                  transform: `scale(${
                    activeScene.baseZoom +
                    (isPlaying ? (sceneElapsed / Math.max(1, activeScene.durationSec)) * 0.06 : 0)
                  })`,
                }}
              />
            )}

            {includeOverlay && (
              <>
                <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#2C1F1A]/75 to-transparent p-4 flex items-start justify-between text-white pointer-events-none">
                  <span className="text-sm font-bold tracking-tight">{t('야옹번역실')}</span>
                  <span className="font-mono-tabular text-xs text-[#FCE8DB]">
                    {String(activeScene.index).padStart(2, '0')} / 05
                  </span>
                </div>

                <div className="absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-[#2C1F1A]/95 via-[#2C1F1A]/65 to-transparent p-4 flex flex-col justify-end gap-2 pointer-events-none">
                  <span className="text-xs font-semibold text-[#F2C9B2]">
                    {activeScene.stepLabel}
                  </span>
                  <p className="text-lg font-bold text-white leading-snug text-balance">
                    {activeScene.headline}
                  </p>
                  <p className="text-xs text-[#F3E8DF] leading-relaxed">
                    {activeScene.subline}
                  </p>
                  <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#D9C8BA] pt-1">
                    <span>yaongtrans.pages.dev</span>
                    <span>{activeScene.durationSec}s</span>
                  </div>
                  <div className="h-1 w-full rounded-full bg-white/25 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#D97757] transition-all duration-100"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(4, Math.round((elapsedTotalSec / Math.max(1, totalDurationSec)) * 100))
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Playback Controls */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-[#6E5C54] font-mono-tabular">
              <span>{t('현재 {step}', { step: activeScene.stepLabel })}</span>
              <span>
                {elapsedTotalSec.toFixed(1)}s / {totalDurationSec.toFixed(0)}s
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {isPlaying ? t('일시정지') : t('5컷 연속 재생')}
              </button>
              <button
                type="button"
                onClick={handleResetPlay}
                aria-label={t('처음부터 다시 재생')}
                className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl bg-[#FDF9F5] hover:bg-[#F7EFE7] border border-[#EADFD4] text-[#3D2E28] inline-flex items-center justify-center transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {scenes.map((scene, idx) => {
                const selected = idx === activeIdx;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => handleSelectScene(idx)}
                    className={`min-h-[40px] rounded-xl text-xs font-medium border transition-colors whitespace-nowrap ${
                      selected
                        ? 'bg-[#FCE8DB] border-[#D97757] text-[#3D2E28]'
                        : 'bg-[#FDF9F5] border-[#EADFD4] text-[#6E5C54] hover:text-[#3D2E28]'
                    }`}
                  >
                    {t('{index}컷', { index: scene.index })}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: 5 Split Scene Editors */}
        <div className="lg:col-span-7 space-y-5">
          {scenes.map((scene, idx) => {
            const isSelected = idx === activeIdx;
            return (
              <article
                key={scene.id}
                className={`bg-white border rounded-3xl p-5 sm:p-6 transition-colors ${
                  isSelected ? 'border-[#D97757]' : 'border-[#EADFD4]'
                }`}
              >
                <div className="flex flex-col sm:flex-row gap-5">
                  {/* 9:16 Thumbnail */}
                  <button
                    type="button"
                    onClick={() => handleSelectScene(idx)}
                    className="relative w-28 sm:w-32 aspect-[9/16] rounded-2xl overflow-hidden bg-[#2C1F1A] border border-[#EADFD4] shrink-0 mx-auto sm:mx-0 group text-left"
                  >
                    {scene.mediaType === 'video' ? (
                      <video
                        src={scene.mediaUrl}
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={scene.mediaUrl}
                        alt={scene.stepLabel}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                        style={{ transform: `scale(${scene.baseZoom})` }}
                      />
                    )}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#2C1F1A]/85 to-transparent p-2.5 text-[11px] font-medium text-white flex items-center justify-between">
                      <span>{t('{index}컷', { index: scene.index })}</span>
                      <span className="font-mono-tabular">{scene.durationSec}s</span>
                    </div>
                  </button>

                  {/* Scene Content & Controls */}
                  <div className="flex-1 space-y-4 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E5C54]">
                        <span className="font-semibold text-[#3D2E28]">{scene.stepLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{scene.mediaType === 'video' ? t('영상 클립') : t('이미지')}</span>
                        <span aria-hidden="true">·</span>
                        <span>{scene.isCustom ? t('사용자 업로드') : t('기본 제공')}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <label
                          htmlFor={`duration-${scene.id}`}
                          className="text-xs text-[#6E5C54] whitespace-nowrap"
                        >
                          {t('길이(초)')}
                        </label>
                        <input
                          id={`duration-${scene.id}`}
                          type="number"
                          min={2}
                          max={15}
                          value={scene.durationSec}
                          onChange={(e) => {
                            const val = Math.min(15, Math.max(2, Number(e.target.value) || 3));
                            updateSceneField(scene.id, { durationSec: val });
                          }}
                          className="w-16 h-9 px-2.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-xs font-mono-tabular text-[#3D2E28] text-center focus:outline-none focus:ring-2 focus:ring-[#D97757]"
                        />
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <input
                        type="text"
                        maxLength={60}
                        value={scene.headline}
                        onChange={(e) => updateSceneField(scene.id, { headline: e.target.value })}
                        aria-label={t('{index}컷 메인 문구', { index: scene.index })}
                        className="w-full h-10 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm font-medium text-[#3D2E28] focus:outline-none focus:ring-2 focus:ring-[#D97757]"
                      />
                      <input
                        type="text"
                        maxLength={80}
                        value={scene.subline}
                        onChange={(e) => updateSceneField(scene.id, { subline: e.target.value })}
                        aria-label={t('{index}컷 보조 설명', { index: scene.index })}
                        className="w-full h-10 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-xs text-[#6E5C54] focus:outline-none focus:ring-2 focus:ring-[#D97757]"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor={`sound-${scene.id}`}
                          className="text-xs text-[#6E5C54] whitespace-nowrap"
                        >
                          {t('상황별 울음소리 (MP3):')}
                        </label>
                        <select
                          id={`sound-${scene.id}`}
                          value={scene.soundPatternId}
                          onChange={(e) =>
                            updateSceneField(scene.id, { soundPatternId: e.target.value })
                          }
                          className="flex-1 min-w-[180px] h-9 px-3 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-xs text-[#3D2E28] focus:outline-none focus:ring-2 focus:ring-[#D97757]"
                        >
                          <option value="">{t('음성 없음 (무음)')}</option>
                          {CAT_VOCAL_DATABASE.map((p) => (
                            <option key={p.id} value={p.id}>
                              {t(p.name)} ({t(p.emotionLabel)})
                            </option>
                          ))}
                        </select>
                        {scene.soundPatternId && (
                          <button
                            type="button"
                            onClick={() =>
                              void playPatternPreview(getPatternById(scene.soundPatternId))
                            }
                            className="h-9 px-3 rounded-xl bg-white hover:bg-[#F7EFE7] border border-[#EADFD4] text-xs font-medium text-[#3D2E28] inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Volume2 className="w-3.5 h-3.5 text-[#D97757]" />
                            {t('미리듣기')}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Per-cut Upload & Export Actions */}
                    <div className="pt-2 flex flex-wrap items-center gap-2">
                      <input
                        ref={(el) => {
                          fileInputsRef.current[scene.id] = el;
                        }}
                        type="file"
                        accept="image/*,video/*"
                        onChange={(e) => {
                          handleSceneMediaUpload(scene.id, e.target.files?.[0]);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => fileInputsRef.current[scene.id]?.click()}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#FDF9F5] hover:bg-[#F7EFE7] border border-[#EADFD4] text-xs font-medium text-[#3D2E28] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#D97757]" />
                        {t('이미지/영상 교체')}
                      </button>

                      {scene.isCustom && (
                        <button
                          type="button"
                          disabled={isExporting}
                          onClick={() => handleRestoreDefaultMedia(scene.id)}
                          className="min-h-[40px] px-3 py-2 rounded-xl bg-[#FDF9F5] hover:bg-[#F7EFE7] border border-[#EADFD4] text-xs font-medium text-[#6E5C54] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap"
                        >
                          <Undo2 className="w-3.5 h-3.5" />
                          {t('기본 복원')}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => void exportSingleImage(scene)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#FDF9F5] border border-[#EADFD4] text-xs font-medium text-[#3D2E28] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {t('이미지 저장')}
                      </button>

                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => void exportSingleVideo(scene)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#FCE8DB] hover:bg-[#F7D7C2] border border-[#F2C9B2] text-xs font-medium text-[#6E3524] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap"
                      >
                        <Film className="w-3.5 h-3.5" />
                        {t('이 컷 영상 저장')}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
};
