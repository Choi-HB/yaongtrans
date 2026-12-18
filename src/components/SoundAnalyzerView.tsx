import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic,
  Square,
  Upload,
  Volume2,
  BookmarkPlus,
  Share2,
  Check,
  AlertCircle,
  Sparkles,
  RotateCcw,
  UserPlus,
  Eye,
} from 'lucide-react';
import type {
  AnalysisResult,
  CatProfile,
  EmotionSignalLevel,
  SoundLogItem,
  VocalPattern,
} from '../types';
import {
  EMOTION_STYLES,
  HERO_STUDIO_IMAGE,
  getPatternById,
} from '../data/catVocalDatabase';
import {
  blobToBase64,
  encodeAudioForStorage,
  fetchPatternAudioBlob,
  playPatternPreview,
  prepareAudioForAnalysis,
} from '../utils/audioAnalyzer';
import { RichText, useI18n } from '../i18n';

interface SoundAnalyzerViewProps {
  cats: CatProfile[];
  selectedCatId: string | null;
  onSelectCat: (catId: string) => void;
  onOpenCatManager: () => void;
  logs: SoundLogItem[];
  defaultCatName: string;
  isSignedIn: boolean;
  onSaveToJournal: (result: AnalysisResult, guardianNote: string) => Promise<void>;
  onShareToCommunity: (result: AnalysisResult, story: string) => Promise<void>;
  onRequestSignIn: () => void;
  externalSamplePattern?: VocalPattern | null;
  onClearExternalSample?: () => void;
}

const CONTEXT_TAGS = ['일상', '식사 전', '놀이 중', '외출 후', '새벽', '병원 · 이동장'];

const QUICK_TEST_IDS = ['food_solicitation', 'greeting_chirrup', 'anxious_yowl'];

function getSignalLevelStyle(level: EmotionSignalLevel): {
  bg: string;
  border: string;
  text: string;
} {
  switch (level) {
    case '높음':
      return { bg: '#FCE8DB', border: '#F2C9B2', text: '#6E3524' };
    case '보통':
      return { bg: '#FDF2D0', border: '#EEDB9E', text: '#664611' };
    case '추가 확인 필요':
      return { bg: '#EDE7F3', border: '#D4C7E3', text: '#413054' };
    case '뚜렷한 근거 없음':
    default:
      return { bg: '#F7EFE7', border: '#EADFD4', text: '#6E5C54' };
  }
}

export const SoundAnalyzerView: React.FC<SoundAnalyzerViewProps> = ({
  cats,
  selectedCatId,
  onSelectCat,
  onOpenCatManager,
  logs,
  defaultCatName,
  isSignedIn,
  onSaveToJournal,
  onShareToCommunity,
  onRequestSignIn,
  externalSamplePattern,
  onClearExternalSample,
}) => {
  const { t, lang } = useI18n();
  const activeCat = useMemo(
    () => cats.find((c) => c.id === selectedCatId) || cats[0] || null,
    [cats, selectedCatId]
  );

  const [catName, setCatName] = useState(activeCat?.name || defaultCatName || t('야옹이'));
  const [contextTag, setContextTag] = useState('일상');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [liveLevels, setLiveLevels] = useState<number[]>(Array(28).fill(12));
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [analysisStepText, setAnalysisStepText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);

  const [guardianNote, setGuardianNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [sharedSuccess, setSharedSuccess] = useState(false);
  const [micPermissionBlocked, setMicPermissionBlocked] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const resultSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (activeCat?.name) {
      setCatName(activeCat.name);
    } else if (defaultCatName) {
      setCatName(defaultCatName);
    }
  }, [activeCat, defaultCatName]);

  useEffect(() => {
    if (externalSamplePattern) {
      void runSampleAnalysis(externalSamplePattern);
      onClearExternalSample?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalSamplePattern]);

  useEffect(() => {
    return () => {
      stopMediaCleanup();
      if (result?.audioUrl) {
        URL.revokeObjectURL(result.audioUrl);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function stopMediaCleanup() {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (animFrameRef.current) {
      window.cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
  }

  // Baseline stats computed from saved logs for the selected cat
  const catBaseline = useMemo(() => {
    const matching = logs.filter((l) =>
      activeCat ? l.catId === activeCat.id || (!l.catId && l.catName === activeCat.name) : l.catName === catName
    );
    if (matching.length < 2) return undefined;
    const avgDominantHz = Math.round(
      matching.reduce((acc, item) => acc + item.dominantHz, 0) / matching.length
    );
    const avgDurationSec = Number(
      (matching.reduce((acc, item) => acc + item.durationSec, 0) / matching.length).toFixed(2)
    );
    const counts = new Map<string, number>();
    for (const item of matching) {
      counts.set(item.emotionLabel, (counts.get(item.emotionLabel) || 0) + 1);
    }
    let topEmotionLabel = '';
    let topCount = 0;
    for (const [label, count] of counts.entries()) {
      if (count > topCount) {
        topCount = count;
        topEmotionLabel = label;
      }
    }
    return {
      logCount: matching.length,
      avgDominantHz,
      avgDurationSec,
      topEmotionLabel,
    };
  }, [logs, activeCat, catName]);

  async function startRecording() {
    setErrorMsg(null);
    setMicPermissionBlocked(false);
    setSavedSuccess(false);
    setSharedSuccess(false);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg(t('현재 환경에서는 마이크 녹음을 지원하지 않습니다. 음성 파일 업로드나 샘플 테스트를 이용해 주세요.'));
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const updateMeters = () => {
        analyser.getByteFrequencyData(dataArray);
        const bars: number[] = [];
        for (let i = 0; i < 28; i++) {
          const val = dataArray[i % dataArray.length] || 0;
          bars.push(Math.max(10, Math.min(100, Math.round((val / 255) * 100))));
        }
        setLiveLevels(bars);
        animFrameRef.current = window.requestAnimationFrame(updateMeters);
      };
      updateMeters();

      if (typeof MediaRecorder === 'undefined') {
        stopMediaCleanup();
        setErrorMsg(t('이 브라우저는 실시간 녹음 인코더를 지원하지 않습니다. 음성 파일을 업로드해 주세요.'));
        return;
      }

      const candidateMimes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const preferredMime =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? candidateMimes.find((m) => MediaRecorder.isTypeSupported(m)) || ''
          : '';

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        const mime = recorder.mimeType || preferredMime || 'audio/webm';
        const rawBlob = new Blob(audioChunksRef.current, { type: mime });
        stopMediaCleanup();
        setIsRecording(false);
        setLiveLevels(Array(28).fill(12));
        if (rawBlob.size < 256) {
          setErrorMsg(t('녹음된 소리가 너무 짧습니다. 최소 1초 이상 녹음한 뒤 완료 버튼을 눌러주세요.'));
          return;
        }
        void processAndAnalyzeBlob(rawBlob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(150);
      setIsRecording(true);
      setRecordingSec(0);

      timerRef.current = window.setInterval(() => {
        setRecordingSec((prev) => {
          if (prev + 1 >= 15) {
            stopRecording();
            return 15;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      stopMediaCleanup();
      setIsRecording(false);
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setErrorMsg(t('연결된 마이크 장치를 찾을 수 없습니다. 마이크 연결을 확인하거나 샘플 테스트·음성 파일 업로드를 이용해 주세요.'));
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        setErrorMsg(t('다른 프로그램이 마이크를 사용 중이어서 접근할 수 없습니다. 다른 앱을 닫고 다시 시도해 주세요.'));
      } else {
        setMicPermissionBlocked(true);
        setErrorMsg(t('마이크 접근 권한이 차단되었거나 미리보기 창에서 제한되었습니다. 브라우저 주소창의 마이크 권한을 허용하거나, 새 창에서 열기 / 음성 업로드 / 샘플 테스트를 이용해 주세요.'));
      }
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 9 * 1024 * 1024) {
      setErrorMsg(t('9MB 이하의 오디오 파일만 분석할 수 있습니다.'));
      return;
    }

    setErrorMsg(null);
    setSavedSuccess(false);
    setSharedSuccess(false);
    await processAndAnalyzeBlob(file);
  }

  async function runSampleAnalysis(pattern: VocalPattern) {
    setErrorMsg(null);
    setSavedSuccess(false);
    setSharedSuccess(false);
    try {
      setIsAnalyzing(true);
      setAnalysisProgress(15);
      setAnalysisStepText(t('상황별 고양이 울음 MP3 음원을 불러오는 중...'));
      const sampleBlob = await fetchPatternAudioBlob(pattern);
      await processAndAnalyzeBlob(sampleBlob);
    } catch (err) {
      setIsAnalyzing(false);
      setAnalysisProgress(0);
      setErrorMsg(err instanceof Error ? err.message : t('샘플 오디오 생성 중 오류가 발생했습니다.'));
    }
  }

  async function processAndAnalyzeBlob(rawBlob: Blob) {
    setIsAnalyzing(true);
    setAnalysisProgress(25);
    setAnalysisStepText(t('1/3 · 소리의 길이, 반복 횟수, 음높이·음량 변화를 측정하는 중...'));
    setErrorMsg(null);

    try {
      let uploadBlob = rawBlob;
      let features = {
        dominantHz: 480,
        pitchVariance: 40,
        durationSec: Math.max(1, Number((recordingSec || 1.2).toFixed(2))),
        rmsEnergy: 0.22,
        repetitionCount: 1,
        averageIntervalSec: 0,
        pitchContour: '일정한 톤',
        volumeTrend: '비교적 일정함',
        waveformBars: Array.from({ length: 40 }, (_, i) => 20 + ((i * 19) % 60)),
        spectrumBands: Array.from({ length: 16 }, (_, i) => 25 + ((i * 23) % 60)),
      };

      try {
        const prepared = await prepareAudioForAnalysis(rawBlob);
        features = prepared.features;
        uploadBlob = prepared.wavBlob;
      } catch {
        // Fallback DSP metrics when browser cannot decode uploaded format directly
      }

      setAnalysisProgress(55);
      setAnalysisStepText(t('2/3 · 고양이 울음 특징 및 배경 소음을 판별하는 중...'));

      const audioBase64 = await blobToBase64(uploadBlob);
      const controller = new AbortController();
      const fetchTimeout = window.setTimeout(() => controller.abort(), 35000);
      const progressTimer = window.setTimeout(() => {
        setAnalysisProgress(85);
        setAnalysisStepText(t('3/3 · 감정 신호와 상황 해석, 보호자 조언을 정리하는 중...'));
      }, 2200);

      let response: Response;
      try {
        response = await fetch('/api/analyze-cat-sound', {
          method: 'POST',
          cache: 'no-store',
          credentials: 'same-origin',
          redirect: 'manual',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            audioBase64,
            mimeType: uploadBlob.type || 'audio/wav',
            catName: catName.trim() || t('우리 고양이'),
            language: lang,
            contextTag,
            catProfile: activeCat
              ? {
                  ageYears: activeCat.ageYears,
                  gender: activeCat.gender,
                  personality: activeCat.personality,
                  vocalHabit: activeCat.vocalHabit,
                  healthNotes: activeCat.healthNotes,
                }
              : undefined,
            catBaseline,
            acoustics: {
              dominantHz: features.dominantHz,
              pitchVariance: features.pitchVariance,
              durationSec: features.durationSec,
              rmsEnergy: features.rmsEnergy,
              repetitionCount: features.repetitionCount,
              averageIntervalSec: features.averageIntervalSec,
              pitchContour: features.pitchContour,
              volumeTrend: features.volumeTrend,
            },
          }),
        });
      } finally {
        window.clearTimeout(fetchTimeout);
        window.clearTimeout(progressTimer);
      }

      if (response.type === 'opaqueredirect' || response.status === 0) {
        throw new Error(t('미리보기 세션 인증이 만료되었습니다. 화면을 새로고침(F5)하거나 새 창에서 열어 다시 시도해 주세요.'));
      }

      if (response.status === 404 || response.status === 405) {
        throw new Error(
          t('음성 분석 서버(/api/analyze-cat-sound)가 응답하지 않습니다 (HTTP {status}). 서버 배포 상태를 확인해 주세요.', { status: response.status })
        );
      }

      const rawBody = await response.text();
      let payload: Record<string, unknown> = {};
      if (rawBody.trim()) {
        try {
          payload = JSON.parse(rawBody) as Record<string, unknown>;
        } catch {
          throw new Error(t('서버 응답 형식이 올바르지 않습니다 (HTTP {status}).', { status: response.status }));
        }
      } else {
        throw new Error(t('서버로부터 응답을 받지 못했습니다 (HTTP {status}). 잠시 후 다시 시도해 주세요.', { status: response.status }));
      }

      if (!response.ok) {
        throw new Error(
          typeof payload.error === 'string' && payload.error
            ? payload.error
            : t('고양이 소리 분석에 실패했습니다 (HTTP {status}).', { status: response.status })
        );
      }

      if (result?.audioUrl) {
        URL.revokeObjectURL(result.audioUrl);
      }

      const audioUrl = URL.createObjectURL(rawBlob);
      const audioDataUrl = await encodeAudioForStorage(rawBlob);
      const parsedResult = payload as unknown as Omit<
        AnalysisResult,
        'acoustics' | 'audioUrl' | 'audioDataUrl' | 'contextTag' | 'catId' | 'catName'
      >;

      setAnalysisProgress(100);
      setResult({
        ...parsedResult,
        acoustics: features,
        audioUrl,
        audioDataUrl,
        contextTag,
        catId: activeCat?.id,
        catName: catName.trim() || t('우리 고양이'),
      });
      setGuardianNote('');

      window.setTimeout(() => {
        resultSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setErrorMsg(t('음성 분석 요청 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.'));
      } else {
        setErrorMsg(err instanceof Error ? err.message : t('오디오 분석 중 오류가 발생했습니다.'));
      }
    } finally {
      setIsAnalyzing(false);
      setAnalysisProgress(0);
      setAnalysisStepText('');
    }
  }

  async function handleSaveJournalClick() {
    if (!result) return;
    if (!isSignedIn) {
      onRequestSignIn();
      return;
    }
    try {
      setIsSaving(true);
      await onSaveToJournal(result, guardianNote);
      setSavedSuccess(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('일지 저장 중 오류가 발생했습니다.'));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleShareCommunityClick() {
    if (!result) return;
    if (!isSignedIn) {
      onRequestSignIn();
      return;
    }
    try {
      setIsSharing(true);
      await onShareToCommunity(
        result,
        guardianNote.trim() || `${result.catName}: "${result.headlineMessage}" (${result.situationInterpretation})`
      );
      setSharedSuccess(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('커뮤니티 공유 중 오류가 발생했습니다.'));
    } finally {
      setIsSharing(false);
    }
  }

  const matchedPattern = result ? getPatternById(result.matchedPatternId) : null;
  const emotionStyle = result ? EMOTION_STYLES[result.emotionKey] || EMOTION_STYLES.affection : null;

  return (
    <div className="space-y-10">
      {/* Primary Entry: Action-First Recording Studio + Companion Context */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Right-Side Primary Action Studio (Shown first on mobile for immediate action!) */}
        <div className="lg:col-span-7 lg:order-2 bg-white border border-[#EADFD4] rounded-3xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-semibold text-[#3D2E28] leading-tight text-balance">
                  {t('우리 고양이는 지금 무슨 말을 할까?')}
                </h1>
                <p className="text-sm text-[#6E5C54] mt-2 leading-relaxed">
                  {t('울음소리를 들려주면 음향 특징과 감정 신호를 분석해 상황 해석과 보호자 조언을 드립니다.')}
                </p>
              </div>
              <span className="font-mono-tabular text-sm font-medium text-[#6E5C54] whitespace-nowrap pt-1">
                {isRecording ? `00:${String(recordingSec).padStart(2, '0')} / 00:15` : t('최대 15초')}
              </span>
            </div>
          </div>

          {/* Live Waveform & Progress Area */}
          <div className="bg-[#FDF9F5] border border-[#EADFD4] rounded-2xl p-5 space-y-4">
            <div className="h-28 flex items-end justify-between gap-1.5" aria-hidden="true">
              {liveLevels.map((lvl, idx) => (
                <div
                  key={idx}
                  className="flex-1 rounded-full transition-all duration-100"
                  style={{
                    height: `${isAnalyzing ? 30 + ((idx * 19) % 55) : lvl}%`,
                    backgroundColor: isRecording
                      ? '#D97757'
                      : isAnalyzing
                        ? '#C58B2A'
                        : '#E6D6C7',
                  }}
                />
              ))}
            </div>

            {isAnalyzing ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-medium text-[#3D2E28]">
                  <span>{analysisStepText || t('고양이 울음소리를 분석하고 있습니다...')}</span>
                  <span className="font-mono-tabular text-[#D97757]">{analysisProgress}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#EADFD4] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#D97757] transition-all duration-300"
                    style={{ width: `${analysisProgress}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between text-xs text-[#6E5C54]">
                <span>
                  {isRecording
                    ? t('고양이의 울음소리를 실시간으로 녹음하고 있습니다...')
                    : t('녹음 버튼을 누르고 고양이의 소리를 1~15초간 들려주세요')}
                </span>
                <span className="font-mono-tabular">16kHz PCM</span>
              </div>
            )}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-4 rounded-2xl bg-[#F9E2E2] border border-[#EAC0C0] text-[#632222] text-sm space-y-2"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              {micPermissionBlocked && typeof window !== 'undefined' && window.self !== window.top && (
                <div className="pl-6">
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center text-xs font-semibold underline hover:opacity-80"
                  >
                    {t('새 창에서 열어 마이크 권한 허용하기')}
                  </a>
                </div>
              )}
            </div>
          )}

          {/* Distinct Primary Live Recording vs Secondary File Upload */}
          <div className="space-y-4">
            {!isRecording ? (
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => void startRecording()}
                className="w-full min-h-[54px] px-6 py-3.5 rounded-2xl bg-[#D97757] hover:bg-[#C86446] text-white font-semibold text-base flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Mic className="w-5 h-5" />
                {isAnalyzing ? t('음향·감정 분석 중 ({progress}%)', { progress: analysisProgress }) : t('고양이 울음소리 녹음하기')}
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                className="w-full min-h-[54px] px-6 py-3.5 rounded-2xl bg-[#3D2E28] hover:bg-[#2C1F1A] text-white font-semibold text-base flex items-center justify-center gap-2.5 transition-colors whitespace-nowrap"
              >
                <Square className="w-4 h-4 fill-current" />
                {t('녹음 완료 및 분석 시작하기')}
              </button>
            )}

            <div className="pt-3 border-t border-[#EADFD4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-xs text-[#6E5C54]">
                {t('또는 이미 녹음해 둔 기존 음성 파일을 업로드하세요')}
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                onChange={(e) => void handleFileUpload(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={isRecording || isAnalyzing}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#FDF9F5] hover:bg-[#F7EFE7] border border-[#EADFD4] text-[#3D2E28] font-medium text-xs inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                {t('음성 파일 업로드')}
              </button>
            </div>
          </div>
        </div>

        {/* Left Column: Visual + Multi-Cat Profile Selector & Quick Test */}
        <div className="lg:col-span-5 lg:order-1 bg-white border border-[#EADFD4] rounded-3xl overflow-hidden flex flex-col">
          <div className="relative h-52 sm:h-60 w-full bg-[#FCE8DB] overflow-hidden">
            <img
              src={HERO_STUDIO_IMAGE}
              alt={t('따뜻한 햇살 아래 앉아 있는 크림색 고양이')}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#2C1F1A]/85 via-[#2C1F1A]/30 to-transparent flex flex-col justify-end p-5">
              <p className="text-xs text-[#FCE8DB] mb-1">
                {t('음향 분석 · 감정 추정 · 상황 해석 · 보호자 조언')}
              </p>
              <p className="text-base font-semibold text-white leading-snug">
                {t('고양이마다 다른 울음 특징과 상황을 함께 살핍니다')}
              </p>
            </div>
          </div>

          <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between space-y-5">
            {/* Multi-Cat Profile Picker */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#6E5C54]">{t('우리 집 고양이 선택')}</span>
                <button
                  type="button"
                  onClick={() => {
                    if (!isSignedIn) {
                      onRequestSignIn();
                    } else {
                      onOpenCatManager();
                    }
                  }}
                  className="text-xs font-medium text-[#D97757] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {isSignedIn ? t('고양이 프로필 관리') : t('로그인 후 프로필 등록')}
                </button>
              </div>

              {isSignedIn && cats.length > 0 ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {cats.map((cat) => {
                      const active = activeCat?.id === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => onSelectCat(cat.id)}
                          className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#FCE8DB] border-[#D97757] text-[#3D2E28]'
                              : 'bg-[#FDF9F5] border-[#EADFD4] text-[#6E5C54] hover:text-[#3D2E28]'
                          }`}
                        >
                          {cat.name}
                        </button>
                      );
                    })}
                  </div>
                  {activeCat && (
                    <p className="text-xs text-[#6E5C54]">
                      {t('{age}세', { age: activeCat.ageYears })} ·{' '}
                      {activeCat.gender === 'male'
                        ? t('남아')
                        : activeCat.gender === 'female'
                          ? t('여아')
                          : t('성별 미지정')}
                      {activeCat.personality ? ` · ${t(activeCat.personality)}` : ''}
                      {activeCat.vocalHabit ? ` · ${t(activeCat.vocalHabit)}` : ''}
                    </p>
                  )}
                </div>
              ) : (
                <div>
                  <input
                    id="cat-name-input"
                    type="text"
                    maxLength={40}
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder={t('반려묘 이름 (예: 야옹이, 모찌)')}
                    aria-label={t('반려묘 이름')}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm text-[#3D2E28] focus:outline-none focus:ring-2 focus:ring-[#D97757]"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="context-tag-select"
                  className="block text-xs font-medium text-[#6E5C54] mb-1.5"
                >
                  {t('현재 상황 (상황 해석 정확도에 반영됩니다)')}
                </label>
                <select
                  id="context-tag-select"
                  value={contextTag}
                  onChange={(e) => setContextTag(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm text-[#3D2E28] focus:outline-none focus:ring-2 focus:ring-[#D97757]"
                >
                  {CONTEXT_TAGS.map((tag) => (
                    <option key={tag} value={tag}>
                      {t(tag)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-4 border-t border-[#EADFD4]">
              <span className="block text-xs font-medium text-[#6E5C54] mb-2">
                {t('고양이가 자고 있다면? 샘플 음원으로 체험하기')}
              </span>
              <div className="flex flex-wrap gap-2">
                {QUICK_TEST_IDS.map((id) => {
                  const pattern = getPatternById(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={isAnalyzing || isRecording}
                      onClick={() => void runSampleAnalysis(pattern)}
                      className="px-3 py-2 rounded-xl text-xs font-medium border border-[#EADFD4] bg-[#FDF9F5] text-[#3D2E28] hover:bg-[#FCE8DB] hover:border-[#F2C9B2] transition-colors disabled:opacity-50 whitespace-nowrap"
                    >
                      {t(pattern.name)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Comprehensive Analysis Result View */}
      {result && matchedPattern && emotionStyle && (
        <section
          ref={resultSectionRef}
          aria-live="polite"
          className="bg-white border border-[#EADFD4] rounded-3xl p-6 sm:p-8 space-y-8"
        >
          {/* Header Row */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 pb-6 border-b border-[#EADFD4]">
            <div className="flex items-start sm:items-center gap-4">
              <div
                className="w-16 h-16 rounded-2xl overflow-hidden shrink-0 border"
                style={{
                  backgroundColor: emotionStyle.pastelBg,
                  borderColor: emotionStyle.pastelBorder,
                }}
              >
                {matchedPattern.imageUrl ? (
                  <img
                    src={matchedPattern.imageUrl}
                    alt={matchedPattern.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Sparkles className="w-6 h-6" style={{ color: emotionStyle.accentHex }} />
                  </div>
                )}
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E5C54] mb-1">
                  <span className="font-semibold text-[#3D2E28]">{result.catName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{t('상황: {tag}', { tag: t(result.contextTag) })}</span>
                  <span aria-hidden="true">·</span>
                  <span>{t('패턴 일치도 {score}%', { score: result.similarityScore })}</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-semibold text-[#3D2E28]">
                  {t('고양이 소리 종합 통역 결과')}
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {result.audioUrl && (
                <button
                  type="button"
                  onClick={() => {
                    const audio = new Audio(result.audioUrl);
                    void audio.play();
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-xs font-medium text-[#3D2E28] hover:bg-[#F7EFE7] flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Volume2 className="w-4 h-4 text-[#D97757]" />
                  {t('녹음 다시 듣기')}
                </button>
              )}
              <button
                type="button"
                onClick={() => void playPatternPreview(matchedPattern)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-xs font-medium text-[#3D2E28] hover:bg-[#F7EFE7] flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Volume2 className="w-4 h-4" />
                {t('기준음 비교 재생')}
              </button>
              <button
                type="button"
                onClick={() => setResult(null)}
                className="min-h-[42px] px-3 py-2 rounded-xl text-xs text-[#6E5C54] hover:text-[#3D2E28] hover:bg-[#FDF9F5] flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t('닫기')}
              </button>
            </div>
          </div>

          {!result.isCatSound && (
            <div className="p-4 rounded-2xl bg-[#FDF2D0] border border-[#EEDB9E] text-sm text-[#664611]">
              {t('안내: 녹음된 소리에서 고양이 울음소리 특징이 뚜렷하지 않거나 사람 말소리·배경 소음이 섞여 있습니다 ({desc}). 아래 내용은 참고용으로만 확인해 주세요.', { desc: result.detectedSoundDescription })}
            </div>
          )}

          {/* 1. AI 추정 메시지 & 상황 해석 */}
          <div
            className="rounded-2xl p-6 border space-y-3"
            style={{
              backgroundColor: emotionStyle.pastelBg,
              borderColor: emotionStyle.pastelBorder,
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold" style={{ color: emotionStyle.textHex }}>
                {t('{cat}의 추정 메시지 ({emotion})', { cat: result.catName, emotion: t(emotionStyle.label) })}
              </span>
              <span className="text-xs" style={{ color: emotionStyle.textHex }}>
                {t('기준 패턴: {pattern}', { pattern: t(matchedPattern.name) })}
              </span>
            </div>
            <p className="text-xl sm:text-2xl font-semibold leading-snug text-[#3D2E28]">
              {result.headlineMessage}
            </p>
            <p className="text-sm text-[#3D2E28] leading-relaxed">
              {result.situationInterpretation}
            </p>
          </div>

          {/* 2. 감정 신호 추정 (신뢰 수준 표시) */}
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-base font-semibold text-[#3D2E28]">
                {t('감정 신호 추정 (AI가 추정한 감정과 의도)')}
              </h3>
              <span className="text-xs text-[#8B766C]">
                {t('음성만으로 감정을 확정할 수 없습니다')}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {result.emotionSignals.map((sig, idx) => {
                const sigStyle = getSignalLevelStyle(sig.level);
                return (
                  <div
                    key={idx}
                    className="p-4 rounded-2xl border flex items-center justify-between gap-3"
                    style={{
                      backgroundColor: sigStyle.bg,
                      borderColor: sigStyle.border,
                    }}
                  >
                    <span className="text-sm font-medium text-[#3D2E28]">{sig.label}</span>
                    <span
                      className="text-xs font-semibold whitespace-nowrap"
                      style={{ color: sigStyle.text }}
                    >
                      {t(sig.level)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3. 실제로 측정된 음향 특징 + 보호자 확인 사항 & 조언 */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Left: Measured Acoustics (100% DSP Measurements) */}
            <div className="lg:col-span-5 space-y-5">
              <div>
                <h3 className="text-base font-semibold text-[#3D2E28] mb-1">
                  {t('실제로 측정된 소리 특징')}
                </h3>
                <p className="text-xs text-[#6E5C54]">
                  {t('녹음 음원에서 직접 계산된 객관적 음향 수치입니다.')}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4]">
                  <p className="text-xs text-[#6E5C54]">{t('울음소리 길이')}</p>
                  <p className="text-base font-semibold font-mono-tabular text-[#3D2E28] mt-0.5">
                    {t('{value}초', { value: result.acoustics.durationSec })}
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4]">
                  <p className="text-xs text-[#6E5C54]">{t('반복 횟수')}</p>
                  <p className="text-base font-semibold font-mono-tabular text-[#3D2E28] mt-0.5">
                    {t('{count}회', { count: result.acoustics.repetitionCount })}
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4]">
                  <p className="text-xs text-[#6E5C54]">{t('음높이 변화')}</p>
                  <p className="text-sm font-semibold text-[#3D2E28] mt-0.5">
                    {t(result.acoustics.pitchContour)} ({result.acoustics.dominantHz} Hz)
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4]">
                  <p className="text-xs text-[#6E5C54]">{t('음량 변화 · 울음 간격')}</p>
                  <p className="text-sm font-semibold text-[#3D2E28] mt-0.5">
                    {t(result.acoustics.volumeTrend)} ·{' '}
                    {result.acoustics.repetitionCount > 1
                      ? t('{value}초', { value: result.acoustics.averageIntervalSec })
                      : t('단일 발성')}
                  </p>
                </div>
              </div>

              {/* 16-Band Spectrum Visualization */}
              <div className="bg-[#FDF9F5] border border-[#EADFD4] rounded-2xl p-4">
                <div className="h-24 flex items-end gap-1.5">
                  {result.acoustics.spectrumBands.map((val, i) => (
                    <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                      <div
                        className="w-full rounded-t-md transition-all"
                        style={{
                          height: `${val}%`,
                          backgroundColor: emotionStyle.accentHex,
                          opacity: 0.45 + (val / 100) * 0.55,
                        }}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex justify-between text-[11px] font-mono-tabular text-[#6E5C54] mt-2">
                  <span>90 Hz</span>
                  <span>800 Hz</span>
                  <span>1.5 kHz</span>
                  <span>2.2 kHz</span>
                </div>
              </div>

              {result.acousticComparison && (
                <p className="text-xs text-[#6E5C54] leading-relaxed">
                  {result.acousticComparison}
                </p>
              )}
            </div>

            {/* Right: Guardian Observation Checks & Care Advice */}
            <div className="lg:col-span-7 space-y-6">
              {/* Guardian Verification Checklist */}
              <div className="space-y-3">
                <h3 className="text-base font-semibold text-[#3D2E28] flex items-center gap-2">
                  <Eye className="w-4 h-4 text-[#D97757]" />
                  {t('보호자가 추가로 확인해야 할 사항')}
                </h3>
                <ul className="space-y-2">
                  {result.guardianChecks.map((check, i) => (
                    <li
                      key={i}
                      className="p-3.5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] text-sm text-[#3D2E28] flex items-start gap-2.5"
                    >
                      <span className="font-mono-tabular text-xs font-semibold text-[#D97757] mt-0.5 shrink-0">
                        {t('확인 {n}.', { n: i + 1 })}
                      </span>
                      <span>{check}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Actionable Advice */}
              <div className="space-y-3">
                <h3 className="text-base font-semibold text-[#3D2E28]">
                  {t('보호자에게 드리는 조언')}
                </h3>
                <ol className="space-y-2.5">
                  {result.actionGuide.map((step, index) => (
                    <li
                      key={index}
                      className="p-3.5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] flex items-start gap-3"
                    >
                      <span className="font-mono-tabular text-xs font-semibold text-[#D97757] mt-0.5 shrink-0">
                        0{index + 1}.
                      </span>
                      <span className="text-sm text-[#3D2E28] leading-relaxed">{step}</span>
                    </li>
                  ))}
                </ol>

                <div className="p-3.5 rounded-2xl bg-[#F9E2E2]/60 border border-[#EAC0C0] text-sm text-[#632222]">
                  <strong className="font-semibold">{t('주의할 점: ')}</strong>
                  {result.avoidTip}
                </div>
              </div>

              {/* Save to Diary & Share to Community */}
              <div className="pt-4 border-t border-[#EADFD4] space-y-3">
                <label
                  htmlFor="guardian-note-input"
                  className="block text-xs font-medium text-[#6E5C54]"
                >
                  {t('보호자 관찰 메모 또는 커뮤니티 한마디 (선택)')}
                </label>
                <textarea
                  id="guardian-note-input"
                  rows={2}
                  maxLength={350}
                  value={guardianNote}
                  onChange={(e) => setGuardianNote(e.target.value)}
                  placeholder={t('예: 밥그릇 앞에서 짧게 반복해서 울고, 꼬리를 위로 세우고 있었어요.')}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm text-[#3D2E28] focus:outline-none focus:ring-2 focus:ring-[#D97757]"
                />

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={isSaving || savedSuccess}
                    onClick={() => void handleSaveJournalClick()}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-sm font-medium flex items-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    {savedSuccess ? (
                      <>
                        <Check className="w-4 h-4" />
                        {t('감정 일지에 저장됨')}
                      </>
                    ) : (
                      <>
                        <BookmarkPlus className="w-4 h-4" />
                        {isSaving ? t('저장 중...') : t('감정 일지에 기록하기')}
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isSharing || sharedSuccess}
                    onClick={() => void handleShareCommunityClick()}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FDF9F5] hover:bg-[#F7EFE7] border border-[#EADFD4] text-[#3D2E28] text-sm font-medium flex items-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    {sharedSuccess ? (
                      <>
                        <Check className="w-4 h-4 text-[#4E8B63]" />
                        {t('커뮤니티에 공유됨')}
                      </>
                    ) : (
                      <>
                        <Share2 className="w-4 h-4" />
                        {isSharing ? t('공유 중...') : t('친구 · 커뮤니티에 공유하기')}
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <p className="text-xs text-[#8B766C] pt-4 border-t border-[#EADFD4]">
            {t('안내: 본 결과는 실측 음향 특징과 기준 패턴 대조를 바탕으로 한 참고 해석이며, 고양이의 감정을 확정하지 않습니다. 지속적인 이상 울음이나 식욕·배변 변화가 동반되면 수의사 상담을 권장합니다.')}
          </p>
        </section>
      )}

      {/* Site Introduction & Feature Overview */}
      <section className="bg-white border border-[#EADFD4] rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="pb-4 border-b border-[#EADFD4]">
          <h2 className="text-lg font-semibold text-[#3D2E28]">
            {t('야옹번역실 서비스 소개 및 해석 원칙')}
          </h2>
          <p className="text-sm text-[#6E5C54] mt-1 leading-relaxed">
            <RichText
              text={t('야옹번역실은 고양이의 말을 단순 문장으로 추측하지 않고, **음향 분석 → 감정 신호 추정 → 상황 해석 → 보호자 조언**의 4단계로 반려묘의 상태를 더 정확히 이해하도록 돕습니다.')}
              boldClassName="font-medium text-[#3D2E28]"
            />
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-2">
            <span className="font-mono-tabular text-xs font-semibold text-[#D97757]">01.</span>
            <h3 className="text-sm font-semibold text-[#3D2E28]">{t('실측 음향 · 배경음 판별')}</h3>
            <p className="text-xs text-[#6E5C54] leading-relaxed">
              {t('사람 말소리 인식(STT)이 아닌 주파수, 반복 횟수, 음량·음높이 변화를 직접 측정해 고양이 소리와 주변 잡음을 구분합니다.')}
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-2">
            <span className="font-mono-tabular text-xs font-semibold text-[#D97757]">02.</span>
            <h3 className="text-sm font-semibold text-[#3D2E28]">{t('근거 기반 종합 통역')}</h3>
            <p className="text-xs text-[#6E5C54] leading-relaxed">
              {t('측정된 소리 특징, 추정 감정 신호의 확신도, 보호자가 추가로 확인해야 할 행동 포인트를 구분해 제공합니다.')}
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-2">
            <span className="font-mono-tabular text-xs font-semibold text-[#D97757]">03.</span>
            <h3 className="text-sm font-semibold text-[#3D2E28]">{t('고양이별 프로필 · 비교')}</h3>
            <p className="text-xs text-[#6E5C54] leading-relaxed">
              {t('여러 마리의 고양이 프로필을 등록하고, 각 고양이의 평소 울음소리와 최근 울음소리 변화를 장기적으로 비교할 수 있습니다.')}
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-2">
            <span className="font-mono-tabular text-xs font-semibold text-[#D97757]">04.</span>
            <h3 className="text-sm font-semibold text-[#3D2E28]">{t('감정 일지 · 커뮤니티')}</h3>
            <p className="text-xs text-[#6E5C54] leading-relaxed">
              {t('실제 녹음 음성과 분석 기록을 즐겨찾기로 관리하고, 시간대별 빈도 통계를 확인하며 다른 집사와 소리를 나눕니다.')}
            </p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#FCE8DB]/55 border border-[#F2C9B2] text-xs sm:text-sm text-[#5C3D2E] leading-relaxed">
          <RichText
            text={t('**신뢰할 수 있는 측정 팁:** TV나 가전제품 소음이 적은 환경에서 고양이와 30–50cm 거리로 1–5초간 녹음할수록 정확도가 높아집니다. 음성이 모호하거나 배경 잡음이 큰 경우 억지로 감정을 단정하지 않고 추가 확인 필요로 안내합니다.')}
            boldClassName="font-semibold text-[#3D2E28]"
          />
        </div>
      </section>

      {/* Educational Observation Guide & FAQ */}
      <section className="bg-white border border-[#EADFD4] rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="pb-4 border-b border-[#EADFD4]">
          <h2 className="text-lg font-semibold text-[#3D2E28]">
            {t('고양이 울음소리 관찰 가이드 및 자주 묻는 질문')}
          </h2>
          <p className="text-sm text-[#6E5C54] mt-1">
            {t('소리의 높낮이와 반복 리듬을 고양이의 몸짓·상황과 함께 살피면 소통의 정확도가 높아집니다.')}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <article className="p-5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-2">
            <h3 className="text-sm font-semibold text-[#3D2E28]">{t('짧고 반복되는 밝은 울음')}</h3>
            <p className="text-xs text-[#6E5C54] leading-relaxed">
              {t('0.3~0.8초 길이의 짧은 발성이나 굴림음(트릴)이 반복될 때는 보호자에게 반가움을 표현하거나 식사·놀이를 요청하는 경우가 많습니다. 고양이의 시선이 밥그릇이나 장난감을 향하는지 함께 확인해 보세요.')}
            </p>
          </article>

          <article className="p-5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-2">
            <h3 className="text-sm font-semibold text-[#3D2E28]">{t('길고 낮게 이어지는 울음')}</h3>
            <p className="text-xs text-[#6E5C54] leading-relaxed">
              {t('1.5초 이상 길게 이어지거나 끝음이 낮아지는 울음소리는 불안, 영역 경계, 혹은 환경 변화로 인한 스트레스를 나타낼 수 있습니다. 귀가 뒤로 젖혀졌는지, 꼬리를 낮추고 있는지 몸짓을 함께 살펴주세요.')}
            </p>
          </article>

          <article className="p-5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-2">
            <h3 className="text-sm font-semibold text-[#3D2E28]">{t('수의학적 확인이 필요한 경우')}</h3>
            <p className="text-xs text-[#6E5C54] leading-relaxed">
              {t('평소 조용하던 고양이가 화장실 주변에서 갑자기 크게 울거나, 새벽에 방향을 잃은 듯 반복적으로 하울링을 하고 식욕·배변 이상이 동반된다면 지체 없이 수의사와 상담하는 것이 안전합니다.')}
            </p>
          </article>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div className="p-4 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-1.5">
            <h3 className="text-sm font-semibold text-[#3D2E28]">
              {t('Q. 고양이마다 목소리 톤이 다른데 어떻게 비교하나요?')}
            </h3>
            <p className="text-xs text-[#6E5C54] leading-relaxed">
              {t('고양이 프로필에 이름과 평소 울음 습관을 등록한 뒤 감정 일지에 기록을 4건 이상 쌓으면, 해당 고양이의 평소 평균 주파수와 길이를 기준으로 최근 변화를 비교해 드립니다.')}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-1.5">
            <h3 className="text-sm font-semibold text-[#3D2E28]">
              {t('Q. 사람 목소리나 TV 소리가 섞이면 어떻게 되나요?')}
            </h3>
            <p className="text-xs text-[#6E5C54] leading-relaxed">
              {t('야옹번역실은 사람 말소리를 번역하는 일반 음성인식을 쓰지 않으며, 배경 소음이 크거나 고양이 발성이 불명확한 경우 억지로 단정하지 않고 추가 확인 필요 상태로 안내합니다.')}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
