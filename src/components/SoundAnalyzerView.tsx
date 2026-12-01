import React, { useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import type { AnalysisResult, VocalPattern } from '../types';
import {
  CAT_VOCAL_DATABASE,
  EMOTION_STYLES,
  HERO_STUDIO_IMAGE,
  getPatternById,
} from '../data/catVocalDatabase';
import {
  blobToBase64,
  encodeAudioForStorage,
  playPatternPreview,
  prepareAudioForAnalysis,
  synthesizeCatSampleWav,
} from '../utils/audioAnalyzer';

interface SoundAnalyzerViewProps {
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

export const SoundAnalyzerView: React.FC<SoundAnalyzerViewProps> = ({
  defaultCatName,
  isSignedIn,
  onSaveToJournal,
  onShareToCommunity,
  onRequestSignIn,
  externalSamplePattern,
  onClearExternalSample,
}) => {
  const [catName, setCatName] = useState(defaultCatName || '모찌');
  const [contextTag, setContextTag] = useState('일상');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [liveLevels, setLiveLevels] = useState<number[]>(Array(28).fill(12));
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);

  const [guardianNote, setGuardianNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [sharedSuccess, setSharedSuccess] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (defaultCatName) {
      setCatName(defaultCatName);
    }
  }, [defaultCatName]);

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

  const [micPermissionBlocked, setMicPermissionBlocked] = useState(false);

  async function startRecording() {
    setErrorMsg(null);
    setMicPermissionBlocked(false);
    setSavedSuccess(false);
    setSharedSuccess(false);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('현재 환경에서는 마이크 녹음을 지원하지 않습니다. 오디오 파일 업로드나 샘플 테스트를 이용해 주세요.');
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
        setErrorMsg('이 브라우저는 실시간 녹음 인코더를 지원하지 않습니다. 오디오 파일을 업로드해 주세요.');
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
          setErrorMsg('녹음된 소리가 너무 짧습니다. 최소 1초 이상 녹음한 뒤 완료 버튼을 눌러주세요.');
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
        setErrorMsg('연결된 마이크 장치를 찾을 수 없습니다. 마이크 연결을 확인하거나 샘플 테스트·오디오 파일 업로드를 이용해 주세요.');
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        setErrorMsg('다른 프로그램이 마이크를 사용 중이어서 접근할 수 없습니다. 다른 앱을 닫고 다시 시도해 주세요.');
      } else {
        setMicPermissionBlocked(true);
        setErrorMsg('마이크 접근 권한이 차단되었거나 미리보기 창에서 제한되었습니다. 브라우저 주소창의 마이크 권한을 허용하거나, 새 창에서 열기 / 오디오 업로드 / 샘플 테스트를 이용해 주세요.');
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
      setErrorMsg('9MB 이하의 오디오 파일만 분석할 수 있습니다.');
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
      const wavBlob = await synthesizeCatSampleWav(pattern);
      await processAndAnalyzeBlob(wavBlob);
    } catch (err) {
      setIsAnalyzing(false);
      setErrorMsg(err instanceof Error ? err.message : '샘플 오디오 생성 중 오류가 발생했습니다.');
    }
  }

  async function processAndAnalyzeBlob(rawBlob: Blob) {
    setIsAnalyzing(true);
    setErrorMsg(null);

    try {
      // Normalize recorded audio to clean 16kHz WAV in a single decode pass
      let uploadBlob = rawBlob;
      let features = {
        dominantHz: 480,
        pitchVariance: 40,
        durationSec: Math.max(1, Number((recordingSec || 1.2).toFixed(2))),
        rmsEnergy: 0.22,
        waveformBars: Array.from({ length: 40 }, (_, i) => 20 + ((i * 19) % 60)),
        spectrumBands: Array.from({ length: 16 }, (_, i) => 25 + ((i * 23) % 60)),
      };

      try {
        const prepared = await prepareAudioForAnalysis(rawBlob);
        features = prepared.features;
        uploadBlob = prepared.wavBlob;
      } catch {
        // Keep original blob and fallback DSP metrics if browser codec decode is unsupported
      }

      const audioBase64 = await blobToBase64(uploadBlob);
      const controller = new AbortController();
      const fetchTimeout = window.setTimeout(() => controller.abort(), 35000);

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
            catName: catName.trim() || '우리 고양이',
            contextTag,
            acoustics: {
              dominantHz: features.dominantHz,
              pitchVariance: features.pitchVariance,
              durationSec: features.durationSec,
              rmsEnergy: features.rmsEnergy,
            },
          }),
        });
      } finally {
        window.clearTimeout(fetchTimeout);
      }

      if (response.type === 'opaqueredirect' || response.status === 0) {
        throw new Error('미리보기 세션 인증이 만료되었습니다. 화면을 새로고침(F5)하거나 새 창에서 열어 다시 시도해 주세요.');
      }

      if (response.status === 404 || response.status === 405) {
        throw new Error(
          `음성 분석 서버(/api/analyze-cat-sound)가 실행 중이 아닙니다 (HTTP ${response.status}). Cloudflare Pages 같은 정적 호스팅에서는 백엔드 API가 동작하지 않으므로 Node.js 서버(server.ts)가 함께 실행되는 환경(AI Studio 또는 Cloud Run)에서 이용해 주세요.`
        );
      }

      const rawBody = await response.text();
      let payload: Record<string, unknown> = {};
      if (rawBody.trim()) {
        try {
          payload = JSON.parse(rawBody) as Record<string, unknown>;
        } catch {
          throw new Error(`서버 응답 형식이 올바르지 않습니다 (HTTP ${response.status}).`);
        }
      } else {
        throw new Error(`서버로부터 응답을 받지 못했습니다 (HTTP ${response.status}). 잠시 후 다시 시도해 주세요.`);
      }

      if (!response.ok) {
        throw new Error(
          typeof payload.error === 'string' && payload.error
            ? payload.error
            : `고양이 소리 분석에 실패했습니다 (HTTP ${response.status}).`
        );
      }

      if (result?.audioUrl) {
        URL.revokeObjectURL(result.audioUrl);
      }

      const audioUrl = URL.createObjectURL(rawBlob);
      const audioDataUrl = await encodeAudioForStorage(rawBlob);
      const parsedResult = payload as unknown as Omit<
        AnalysisResult,
        'acoustics' | 'audioUrl' | 'audioDataUrl' | 'contextTag' | 'catName'
      >;
      setResult({
        ...parsedResult,
        acoustics: features,
        audioUrl,
        audioDataUrl,
        contextTag,
        catName: catName.trim() || '우리 고양이',
      });
      setGuardianNote('');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setErrorMsg('음성 분석 요청 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : '오디오 분석 중 오류가 발생했습니다.');
      }
    } finally {
      setIsAnalyzing(false);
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
      setErrorMsg(err instanceof Error ? err.message : '일지 저장 중 오류가 발생했습니다.');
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
        guardianNote.trim() || `${result.catName}의 "${result.matchedPatternName}" 소리를 해석해 보았어요.`
      );
      setSharedSuccess(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '커뮤니티 공유 중 오류가 발생했습니다.');
    } finally {
      setIsSharing(false);
    }
  }

  const matchedPattern = result ? getPatternById(result.matchedPatternId) : null;
  const emotionStyle = result ? EMOTION_STYLES[result.emotionKey] || EMOTION_STYLES.affection : null;

  return (
    <div className="space-y-10">
      {/* Hero + Recording Studio 2-Column Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Column: Editorial Warm Cat Visual & Companion Context */}
        <div className="lg:col-span-6 bg-white border border-[#EADFD4] rounded-3xl overflow-hidden flex flex-col">
          <div className="relative h-60 sm:h-72 lg:h-64 w-full bg-[#FCE8DB] overflow-hidden">
            <img
              src={HERO_STUDIO_IMAGE}
              alt="따뜻한 햇살 아래 앉아 있는 크림색 고양이"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#2C1F1A]/85 via-[#2C1F1A]/30 to-transparent flex flex-col justify-end p-6">
              <p className="text-xs text-[#FCE8DB] mb-1">
                야옹번역실 · 반려묘 울음소리 감정 통역 스튜디오
              </p>
              <h1 className="text-2xl sm:text-3xl font-semibold text-white leading-tight">
                고양이의 작은 야옹 속에 담긴 마음을 들어보세요
              </h1>
              <p className="text-xs sm:text-sm text-[#FDF9F5]/90 mt-2 leading-relaxed">
                울음소리를 녹음해 감정을 통역하고, 맞춤 케어 가이드·감정 일지·빈도 알림·집사 커뮤니티까지 한곳에서 관리합니다.
              </p>
            </div>
          </div>

          <div className="p-6 sm:p-7 flex-1 flex flex-col justify-between space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="cat-name-input"
                  className="block text-xs font-medium text-[#6E5C54] mb-1.5"
                >
                  반려묘 이름
                </label>
                <input
                  id="cat-name-input"
                  type="text"
                  maxLength={40}
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="예: 모찌, 치즈"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm text-[#3D2E28] focus:outline-none focus:ring-2 focus:ring-[#D97757]"
                />
              </div>

              <div>
                <label
                  htmlFor="context-tag-select"
                  className="block text-xs font-medium text-[#6E5C54] mb-1.5"
                >
                  현재 상황
                </label>
                <select
                  id="context-tag-select"
                  value={contextTag}
                  onChange={(e) => setContextTag(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm text-[#3D2E28] focus:outline-none focus:ring-2 focus:ring-[#D97757]"
                >
                  {CONTEXT_TAGS.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-4 border-t border-[#EADFD4]">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-medium text-[#6E5C54]">
                  고양이가 자고 있다면? 음향 합성 샘플로 바로 테스트하기
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {QUICK_TEST_IDS.map((id) => {
                  const pattern = getPatternById(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={isAnalyzing || isRecording}
                      onClick={() => void runSampleAnalysis(pattern)}
                      className="px-3.5 py-2 rounded-xl text-xs font-medium border border-[#EADFD4] bg-[#FDF9F5] text-[#3D2E28] hover:bg-[#FCE8DB] hover:border-[#F2C9B2] transition-colors disabled:opacity-50 whitespace-nowrap"
                    >
                      {pattern.name} 테스트
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Live Acoustic Recording Studio */}
        <div className="lg:col-span-6 bg-white border border-[#EADFD4] rounded-3xl p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4 mb-5">
              <div>
                <h2 className="text-lg font-semibold text-[#3D2E28]">
                  고양이 소리 녹음 스튜디오
                </h2>
                <p className="text-sm text-[#6E5C54] mt-0.5">
                  실시간 마이크로 녹음하거나 오디오 파일을 올려 데이터베이스와 비교합니다.
                </p>
              </div>
              <span className="font-mono-tabular text-sm font-medium text-[#6E5C54] whitespace-nowrap">
                {isRecording ? `00:${String(recordingSec).padStart(2, '0')} / 00:15` : '최대 15초'}
              </span>
            </div>

            {/* Live Waveform Box */}
            <div className="bg-[#FDF9F5] border border-[#EADFD4] rounded-2xl p-5 mb-6">
              <div className="h-28 flex items-end justify-between gap-1.5" aria-hidden="true">
                {liveLevels.map((lvl, idx) => (
                  <div
                    key={idx}
                    className="flex-1 rounded-full transition-all duration-100"
                    style={{
                      height: `${isAnalyzing ? 35 + ((idx * 17) % 45) : lvl}%`,
                      backgroundColor: isRecording
                        ? '#D97757'
                        : isAnalyzing
                          ? '#C58B2A'
                          : '#E6D6C7',
                    }}
                  />
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between text-xs text-[#6E5C54]">
                <span>
                  {isRecording
                    ? '고양이의 울음소리를 듣고 있습니다...'
                    : isAnalyzing
                      ? '주파수 스펙트럼 추출 및 데이터베이스 대조 중...'
                      : '마이크 버튼을 눌러 1~15초간 소리를 들려주세요'}
                </span>
                <span className="font-mono-tabular">16kHz PCM</span>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-5 p-4 rounded-2xl bg-[#F9E2E2] border border-[#EAC0C0] text-[#632222] text-sm space-y-2"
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
                    새 창에서 열어 마이크 권한 허용하기
                  </a>
                </div>
              )}
            </div>
          )}

          {/* Primary Studio Controls */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {!isRecording ? (
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => void startRecording()}
                className="flex-1 min-h-[48px] px-6 py-3 rounded-2xl bg-[#D97757] hover:bg-[#C86446] text-white font-medium text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Mic className="w-4 h-4" />
                {isAnalyzing ? '감정 해석 중...' : '녹음 시작하기'}
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                className="flex-1 min-h-[48px] px-6 py-3 rounded-2xl bg-[#3D2E28] hover:bg-[#2C1F1A] text-white font-medium text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Square className="w-4 h-4 fill-current" />
                녹음 완료 및 해석하기
              </button>
            )}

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
              className="min-h-[48px] px-5 py-3 rounded-2xl bg-[#FDF9F5] hover:bg-[#F7EFE7] border border-[#EADFD4] text-[#3D2E28] font-medium text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              오디오 파일 올리기
            </button>
          </div>
        </div>
      </section>

      {/* Analysis Result View */}
      {result && matchedPattern && emotionStyle && (
        <section
          aria-live="polite"
          className="bg-white border border-[#EADFD4] rounded-3xl p-6 sm:p-8 space-y-8"
        >
          {/* Top Emotion Summary Row */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-[#EADFD4]">
            <div className="flex items-start sm:items-center gap-5">
              <div
                className="w-20 h-20 rounded-2xl overflow-hidden shrink-0 border"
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
                    <Sparkles className="w-7 h-7" style={{ color: emotionStyle.accentHex }} />
                  </div>
                )}
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E5C54] mb-1">
                  <span>{result.catName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{result.contextTag}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{result.acoustics.dominantHz} Hz</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{result.acoustics.durationSec}초</span>
                </div>
                <h2 className="text-2xl font-semibold text-[#3D2E28]">
                  {result.emotionLabel}
                </h2>
                <p className="text-sm text-[#6E5C54] mt-1">
                  데이터베이스 매칭: <strong className="font-medium text-[#3D2E28]">{result.matchedPatternName}</strong> (일치도 <span className="font-mono-tabular">{result.similarityScore}%</span>)
                </p>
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
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm font-medium text-[#3D2E28] hover:bg-[#F7EFE7] flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Volume2 className="w-4 h-4" />
                  녹음 다시 듣기
                </button>
              )}
              <button
                type="button"
                onClick={() => void playPatternPreview(matchedPattern)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm font-medium text-[#3D2E28] hover:bg-[#F7EFE7] flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Volume2 className="w-4 h-4" />
                기준음 비교 재생
              </button>
              <button
                type="button"
                onClick={() => setResult(null)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl text-sm text-[#6E5C54] hover:text-[#3D2E28] hover:bg-[#FDF9F5] flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                닫기
              </button>
            </div>
          </div>

          {!result.isCatSound && (
            <div className="p-4 rounded-2xl bg-[#FDF2D0] border border-[#EEDB9E] text-sm text-[#664611]">
              안내: 녹음된 소리에서 고양이 울음소리 특징이 약하게 감지되었습니다 ({result.detectedSoundDescription}). 아래 결과는 가장 근접한 음향 패턴 기준의 참고 해석입니다.
            </div>
          )}

          {/* Cat Translation Message */}
          <div
            className="rounded-2xl p-6 border"
            style={{
              backgroundColor: emotionStyle.pastelBg,
              borderColor: emotionStyle.pastelBorder,
            }}
          >
            <p className="text-xs font-medium mb-2" style={{ color: emotionStyle.textHex }}>
              {result.catName}의 속마음 번역
            </p>
            <p className="text-xl sm:text-2xl font-semibold leading-snug text-[#3D2E28]">
              “{result.translation}”
            </p>
            <p className="text-sm mt-3 leading-relaxed" style={{ color: emotionStyle.textHex }}>
              {result.acousticComparison}
            </p>
          </div>

          {/* Two-column Acoustic Comparison & Action Guide */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Acoustic Database Match Chart */}
            <div className="lg:col-span-5 space-y-5">
              <div>
                <h3 className="text-base font-semibold text-[#3D2E28] mb-1">
                  음향 스펙트럼 및 데이터베이스 비교
                </h3>
                <p className="text-xs text-[#6E5C54]">
                  실측 주파수({result.acoustics.dominantHz} Hz)와 기준 DB({matchedPattern.freqRangeHz[0]}–{matchedPattern.freqRangeHz[1]} Hz) 대조
                </p>
              </div>

              {/* 16-Band Spectrum Visualization */}
              <div className="bg-[#FDF9F5] border border-[#EADFD4] rounded-2xl p-4">
                <div className="h-28 flex items-end gap-1.5">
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

              {/* Top 3 DB Candidate Matches */}
              <div className="space-y-3">
                <p className="text-xs font-medium text-[#6E5C54]">유사도 상위 패턴</p>
                {(result.secondaryPatterns.length > 0
                  ? result.secondaryPatterns
                  : [
                      {
                        patternId: result.matchedPatternId,
                        patternName: result.matchedPatternName,
                        similarity: result.similarityScore,
                      },
                    ]
                ).map((item) => (
                  <div key={item.patternId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#3D2E28] font-medium truncate pr-2">
                        {item.patternName}
                      </span>
                      <span className="font-mono-tabular text-[#6E5C54] shrink-0">
                        {item.similarity}%
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#F7EFE7] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, Math.max(8, item.similarity))}%`,
                          backgroundColor: emotionStyle.accentHex,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Guardian Action Guide */}
            <div className="lg:col-span-7 space-y-5">
              <div>
                <h3 className="text-base font-semibold text-[#3D2E28] mb-1">
                  집사 행동 가이드
                </h3>
                <p className="text-xs text-[#6E5C54]">
                  현재 감정에 맞추어 바로 실천할 수 있는 맞춤 케어 방법입니다.
                </p>
              </div>

              <ol className="space-y-3">
                {result.actionGuide.map((step, index) => (
                  <li
                    key={index}
                    className="p-4 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] flex items-start gap-3"
                  >
                    <span className="font-mono-tabular text-xs font-semibold text-[#D97757] mt-0.5 shrink-0">
                      0{index + 1}.
                    </span>
                    <span className="text-sm text-[#3D2E28] leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>

              <div className="p-4 rounded-2xl bg-[#F9E2E2]/60 border border-[#EAC0C0] text-sm text-[#632222]">
                <strong className="font-semibold">피해야 할 행동: </strong>
                {result.avoidTip}
              </div>

              {/* Save to Diary & Share to Community Controls */}
              <div className="pt-4 border-t border-[#EADFD4] space-y-3">
                <label
                  htmlFor="guardian-note-input"
                  className="block text-xs font-medium text-[#6E5C54]"
                >
                  일지 메모 또는 커뮤니티 한마디 (선택)
                </label>
                <textarea
                  id="guardian-note-input"
                  rows={2}
                  maxLength={350}
                  value={guardianNote}
                  onChange={(e) => setGuardianNote(e.target.value)}
                  placeholder="예: 저녁 밥 주기 10분 전에 부엌 앞에서 이렇게 울었어요."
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
                        감정 일지에 저장됨
                      </>
                    ) : (
                      <>
                        <BookmarkPlus className="w-4 h-4" />
                        {isSaving ? '저장 중...' : '감정 일지에 기록하기'}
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
                        커뮤니티에 공유됨
                      </>
                    ) : (
                      <>
                        <Share2 className="w-4 h-4" />
                        {isSharing ? '공유 중...' : '친구 · 커뮤니티에 공유하기'}
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Site Introduction & Feature Overview */}
      <section className="bg-white border border-[#EADFD4] rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="pb-4 border-b border-[#EADFD4]">
          <h2 className="text-lg font-semibold text-[#3D2E28]">
            야옹번역실 서비스 소개
          </h2>
          <p className="text-sm text-[#6E5C54] mt-1 leading-relaxed">
            야옹번역실은 반려묘의 울음소리를 음향 주파수와 발성 패턴으로 분석해 감정과 속마음을 번역하고, 집사가 바로 실천할 수 있는 돌봄 가이드와 기록 관리를 돕는 반려묘 소통 웹 앱입니다.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-2">
            <span className="font-mono-tabular text-xs font-semibold text-[#D97757]">01.</span>
            <h3 className="text-sm font-semibold text-[#3D2E28]">소리 분석 · 감정 통역</h3>
            <p className="text-xs text-[#6E5C54] leading-relaxed">
              실시간 마이크 녹음이나 오디오 파일을 올리면 주파수·억양을 분석해 고양이의 속마음과 행동 가이드를 알려줍니다.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-2">
            <span className="font-mono-tabular text-xs font-semibold text-[#D97757]">02.</span>
            <h3 className="text-sm font-semibold text-[#3D2E28]">8종 울음소리 기준 DB</h3>
            <p className="text-xs text-[#6E5C54] leading-relaxed">
              반가운 트릴, 식사 요청, 불안·경계 등 대표 고양이 발성 8종의 주파수 대역과 의미를 비교하고 기준음을 들어볼 수 있습니다.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-2">
            <span className="font-mono-tabular text-xs font-semibold text-[#D97757]">03.</span>
            <h3 className="text-sm font-semibold text-[#3D2E28]">감정 일지 · 빈도 알림</h3>
            <p className="text-xs text-[#6E5C54] leading-relaxed">
              분석 결과와 실제 녹음 소리를 날짜별로 기록해 다시 듣고, 시간대별 울음 빈도와 야간 이상 징후 알림 기준을 설정합니다.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-2">
            <span className="font-mono-tabular text-xs font-semibold text-[#D97757]">04.</span>
            <h3 className="text-sm font-semibold text-[#3D2E28]">집사 소리 공유 커뮤니티</h3>
            <p className="text-xs text-[#6E5C54] leading-relaxed">
              우리 고양이의 녹음 소리와 에피소드를 다른 집사들과 공유하고, 공감과 댓글로 따뜻한 소통을 나눌 수 있습니다.
            </p>
          </div>
        </div>
      </section>

      {/* How Analysis Works & Accuracy Guide */}
      <section className="bg-white border border-[#EADFD4] rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-[#EADFD4]">
          <div>
            <h2 className="text-lg font-semibold text-[#3D2E28]">
              고양이 소리 분석 원리 및 정확도 안내
            </h2>
            <p className="text-sm text-[#6E5C54] mt-1">
              실측 음향 수치 추출, 발성 판별, 8종 기준 데이터베이스 대조를 순서대로 거쳐 감정을 해석합니다.
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-[#8B766C] whitespace-nowrap">
            권장 녹음 길이 1–5초
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-2">
            <span className="font-mono-tabular text-xs font-semibold text-[#D97757]">01.</span>
            <h3 className="text-sm font-semibold text-[#3D2E28]">
              음향 주파수 · 파형 측정
            </h3>
            <p className="text-xs text-[#6E5C54] leading-relaxed">
              녹음된 소리를 16kHz 표준 음원으로 정리한 뒤, 주 주파수(Hz), 음높이 변화 폭, 발성 길이, 음량 에너지(RMS)와 16개 주파수 대역 분포를 직접 계산합니다.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-2">
            <span className="font-mono-tabular text-xs font-semibold text-[#D97757]">02.</span>
            <h3 className="text-sm font-semibold text-[#3D2E28]">
              실제 고양이 발성 판별
            </h3>
            <p className="text-xs text-[#6E5C54] leading-relaxed">
              오디오 파형과 실측 수치를 함께 확인해 실제 고양이 울음소리인지, 사람의 말소리나 생활 소음·무음인지를 먼저 구분하여 안내합니다.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-2">
            <span className="font-mono-tabular text-xs font-semibold text-[#D97757]">03.</span>
            <h3 className="text-sm font-semibold text-[#3D2E28]">
              8종 데이터베이스 대조
            </h3>
            <p className="text-xs text-[#6E5C54] leading-relaxed">
              실측된 음향 특징과 집사가 선택한 현재 상황(식사 전, 놀이 중, 새벽 등)을 8가지 대표 고양이 발성 기준과 비교해 맞춤 행동 가이드를 제공합니다.
            </p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#FCE8DB]/55 border border-[#F2C9B2] text-xs sm:text-sm text-[#5C3D2E] leading-relaxed">
          <strong className="font-semibold text-[#3D2E28]">더 정확하게 측정하는 방법: </strong>
          TV나 가전제품 소음이 적은 실내에서 고양이와 30–50cm 거리로 녹음할수록 주파수·억양 판별이 정확해집니다. 고양이마다 타고난 음역대가 다르므로 해석 결과는 일상 소통 참고용으로 활용해 주시고, 지속적인 이상 울음이 보일 경우 수의사 상담을 권장합니다.
        </div>
      </section>
    </div>
  );
};
