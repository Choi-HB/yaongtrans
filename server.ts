import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/webm',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/aac',
]);

const VOCAL_DB_SUMMARY = [
  {
    id: 'greeting_chirrup',
    name: '반가운 애교 트릴 (Greeting Chirrup)',
    emotionKey: 'affection',
    freqRangeHz: '520–980 Hz',
    typicalDurationSec: '0.4–1.1초',
    traits: '입을 다문 채 내는 부드러운 상승 톤, 끝음이 살짝 올라감',
  },
  {
    id: 'food_solicitation',
    name: '간식·밥 요청 야옹 (Food Solicitation)',
    emotionKey: 'hunger',
    freqRangeHz: '380–760 Hz',
    typicalDurationSec: '0.6–1.6초',
    traits: '일정한 리듬의 또렷한 중·고음, 간헐적 반복, 호소력 있는 억양',
  },
  {
    id: 'content_purr',
    name: '안정감 그르렁 (Content Purr)',
    emotionKey: 'affection',
    freqRangeHz: '25–150 Hz',
    typicalDurationSec: '1.5–8.0초',
    traits: '규칙적인 저주파 연속 진동음, 편안하고 안정된 호흡 주기',
  },
  {
    id: 'playful_trill',
    name: '놀이 조르기 냐옹 (Playful Trill)',
    emotionKey: 'play',
    freqRangeHz: '480–890 Hz',
    typicalDurationSec: '0.5–1.3초',
    traits: '짧고 경쾌하게 튀는 음색, 음높이 변화가 크고 발랄함',
  },
  {
    id: 'anxious_yowl',
    name: '불안·경계 하울링 (Anxious Yowl)',
    emotionKey: 'anxiety',
    freqRangeHz: '240–540 Hz',
    typicalDurationSec: '1.4–4.0초',
    traits: '길게 늘어지는 낮은 중저음, 끝이 가라앉거나 떨림이 있음',
  },
  {
    id: 'hunting_chatter',
    name: '창밖 채터링 (Hunting Chattering)',
    emotionKey: 'curiosity',
    freqRangeHz: '700–1600 Hz',
    typicalDurationSec: '0.8–2.5초',
    traits: '턱을 떨며 내는 스타카토형 연속 고주파 짧은 파열음',
  },
  {
    id: 'distress_cry',
    name: '불편·통증 호소 (Distress Cry)',
    emotionKey: 'distress',
    freqRangeHz: '620–1350 Hz',
    typicalDurationSec: '0.9–2.8초',
    traits: '날카롭고 거친 고음, 에너지 변동이 크고 급박함',
  },
  {
    id: 'door_demand',
    name: '문 열기·관심 요구 (Door Demand)',
    emotionKey: 'demand',
    freqRangeHz: '420–820 Hz',
    typicalDurationSec: '0.7–1.8초',
    traits: '단호하고 끊어지는 중음역 반복 발성, 점차 음량이 커짐',
  },
];

const VALID_PATTERN_IDS = new Set(VOCAL_DB_SUMMARY.map((item) => item.id));

type OutputLanguage = 'ko' | 'en' | 'ja' | 'zh';

function normalizeOutputLanguage(value: unknown): OutputLanguage {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (v.startsWith('en')) return 'en';
  if (v.startsWith('ja')) return 'ja';
  if (v.startsWith('zh')) return 'zh';
  return 'ko';
}

const OUTPUT_LANGUAGE_INSTRUCTIONS: Record<OutputLanguage, string> = {
  ko: '',
  en: '\n\n[Output language]\nWrite every human-readable text field (detectedSoundDescription, emotionLabel, matchedPatternName, headlineMessage, situationInterpretation, emotionSignals[].label, guardianChecks[], translation, acousticComparison, actionGuide[], avoidTip) in natural English. IMPORTANT: emotionSignals[].level values must still be exactly one of the Korean enum values: \'높음\', \'보통\', \'추가 확인 필요\', \'뚜렷한 근거 없음\' (internal codes that the client translates).',
  ja: '\n\n[出力言語]\n人間が読むすべてのテキスト項目（detectedSoundDescription, emotionLabel, matchedPatternName, headlineMessage, situationInterpretation, emotionSignals[].label, guardianChecks[], translation, acousticComparison, actionGuide[], avoidTip）は自然な日本語で書いてください。重要な注意：emotionSignals[].level は必ず韓国語の内部コード \'높음\', \'보통\', \'추가 확인 필요\', \'뚜렷한 근거 없음\' のいずれかのままにしてください（画面側で翻訳して表示します）。',
  zh: '\n\n[输出语言]\n所有面向人类的文本字段（detectedSoundDescription、emotionLabel、matchedPatternName、headlineMessage、situationInterpretation、emotionSignals[].label、guardianChecks[]、translation、acousticComparison、actionGuide[]、avoidTip）请用自然的简体中文书写。重要：emotionSignals[].level 仍必须恰好是以下韩语内部代码之一：\'높음\'、\'보통\'、\'추가 확인 필요\'、\'뚜렷한 근거 없음\'（客户端会翻译显示）。',
};

const FALLBACK_TEXT: Record<
  OutputLanguage,
  {
    emotionLabel: string;
    signals: { label: string; level: string }[];
    checks: string[];
    headline: string;
    translation: string;
    actionGuide: string[];
    avoidTip: string;
    situation: (pitchContour: string, contextTag: string) => string;
    audioInspectInstruction: string;
    errors: Record<string, string>;
  }
> = {
  ko: {
    emotionLabel: '감정 추정 완료',
    signals: [
      { label: '관심·요구 가능성', level: '보통' },
      { label: '불안 신호', level: '추가 확인 필요' },
      { label: '경계 신호', level: '뚜렷한 근거 없음' },
    ],
    checks: [
      '고양이가 밥그릇, 문, 또는 보호자 중 어디를 바라보고 있는지 확인해 보세요.',
      '꼬리 위치와 귀 방향 등 평소와 다른 행동이 동반되는지 함께 살펴보세요.',
    ],
    headline: '보호자의 관심을 바라는 신호일 가능성이 있습니다.',
    translation: '보호자의 반응을 기다리는 울음소리로 추정됩니다.',
    actionGuide: ['주변 환경을 먼저 살핀 뒤 고양이의 시선 방향을 확인해 주세요.'],
    avoidTip: '갑작스러운 큰 소리나 급한 움직임은 피해주세요.',
    situation: (pitchContour, contextTag) =>
      `${pitchContour}의 발성이 감지되었으며, 현재 상황(${contextTag})을 함께 고려해 상태를 살펴볼 필요가 있습니다.`,
    audioInspectInstruction: 'Briefly report in Korean only:',
    errors: {
      missingKey: 'Cloudflare Pages 환경 변수(GEMINI_API_KEY)가 설정되지 않았습니다. Cloudflare 대시보드의 Variables and Secrets에서 추가해 주세요.',
      invalidJson: '올바른 JSON 요청 형식이 아닙니다.',
      invalidAudio: '유효한 오디오 파일이 필요합니다 (최대 9MB).',
      unsupportedFormat: '지원하지 않는 오디오 형식입니다. WAV, WebM, MP3, OGG, MP4 오디오를 사용해 주세요.',
      permissionDenied: 'Gemini API 키 권한이 유효하지 않습니다. Cloudflare Pages 환경 변수 GEMINI_API_KEY를 확인해 주세요.',
      rateLimited: '요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.',
      timeout: '음성 분석 서버 응답이 지연되고 있습니다. 잠시 후 다시 시도해 주세요.',
      modelNotFound: '요청한 AI 모델을 찾을 수 없습니다. 서버 모델 설정을 확인해 주세요.',
      generic: '음성 분석 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.',
    },
  },
  en: {
    emotionLabel: 'Emotion estimated',
    signals: [
      { label: 'Possible attention/need', level: '보통' },
      { label: 'Anxiety signal', level: '추가 확인 필요' },
      { label: 'Alert signal', level: '뚜렷한 근거 없음' },
    ],
    checks: [
      'Check whether your cat is looking at the food bowl, the door or you.',
      'See whether its tail position, ear direction or other behavior differs from usual.',
    ],
    headline: 'This may be a signal asking for your attention.',
    translation: 'This call is estimated to be waiting for your response.',
    actionGuide: ['Check the surroundings first, then see where your cat is looking.'],
    avoidTip: 'Avoid sudden loud noises or rushed movements.',
    situation: (pitchContour, contextTag) =>
      `A voice with a "${pitchContour}" contour was detected; review your cat’s state together with the current situation (${contextTag}).`,
    audioInspectInstruction: 'Briefly report in English only:',
    errors: {
      missingKey: 'The Cloudflare Pages environment variable (GEMINI_API_KEY) is not set. Please add it under Variables and Secrets in the Cloudflare dashboard.',
      invalidJson: 'The request body is not valid JSON.',
      invalidAudio: 'A valid audio file is required (up to 9MB).',
      unsupportedFormat: 'Unsupported audio format. Please use WAV, WebM, MP3, OGG or MP4 audio.',
      permissionDenied: 'The Gemini API key is not valid. Please check the Cloudflare Pages environment variable GEMINI_API_KEY.',
      rateLimited: 'Rate limit exceeded. Please try again shortly.',
      timeout: 'The sound analysis server is responding slowly. Please try again shortly.',
      modelNotFound: 'The requested AI model was not found. Please check the server model settings.',
      generic: 'A problem occurred during sound analysis. Please try again shortly.',
    },
  },
  ja: {
    emotionLabel: '感情推定完了',
    signals: [
      { label: '注目・要求の可能性', level: '보통' },
      { label: '不安シグナル', level: '추가 확인 필요' },
      { label: '警戒シグナル', level: '뚜렷한 근거 없음' },
    ],
    checks: [
      '猫が餌皿・ドア・飼い主のどこを見ているか確認してください。',
      'しっぽの位置や耳の向きなど、普段と違う行動がないか一緒に見てください。',
    ],
    headline: '飼い主の注目を求めているサインかもしれません。',
    translation: '飼い主の反応を待っている鳴き声と推定されます。',
    actionGuide: ['周囲の環境を確認してから、猫の視線の方向を見てください。'],
    avoidTip: '突然の大きな音や急な動きは避けてください。',
    situation: (pitchContour, contextTag) =>
      `「${pitchContour}」の発声が検出されました。現在の状況（${contextTag}）もあわせて状態を確認する必要があります。`,
    audioInspectInstruction: 'Briefly report in Japanese only:',
    errors: {
      missingKey: 'Cloudflare Pages の環境変数（GEMINI_API_KEY）が設定されていません。Cloudflare ダッシュボードの Variables and Secrets で追加してください。',
      invalidJson: 'リクエストが正しい JSON 形式ではありません。',
      invalidAudio: '有効な音声ファイルが必要です（最大9MB）。',
      unsupportedFormat: '対応していない音声形式です。WAV、WebM、MP3、OGG、MP4 の音声をご利用ください。',
      permissionDenied: 'Gemini API キーの権限が無効です。Cloudflare Pages の環境変数 GEMINI_API_KEY を確認してください。',
      rateLimited: 'リクエストの上限を超えました。しばらくしてから再試行してください。',
      timeout: '音声分析サーバーの応答が遅れています。しばらくしてから再試行してください。',
      modelNotFound: '要求された AI モデルが見つかりません。サーバーのモデル設定を確認してください。',
      generic: '音声分析中に問題が発生しました。しばらくしてから再試行してください。',
    },
  },
  zh: {
    emotionLabel: '情绪推测完成',
    signals: [
      { label: '可能需要关注/有需求', level: '보통' },
      { label: '不安信号', level: '추가 확인 필요' },
      { label: '警戒信号', level: '뚜렷한 근거 없음' },
    ],
    checks: [
      '请确认猫咪正在看着食盆、门还是您。',
      '请留意尾巴位置、耳朵朝向等是否有与平时不同的行为。',
    ],
    headline: '这可能是希望得到主人关注的信号。',
    translation: '推测这是在等待主人回应的叫声。',
    actionGuide: ['请先观察周围环境，再确认猫咪的视线方向。'],
    avoidTip: '请避免突然的大声或急促的动作。',
    situation: (pitchContour, contextTag) =>
      `检测到“${pitchContour}”的发声；请结合当前情境（${contextTag}）一起观察猫咪的状态。`,
    audioInspectInstruction: 'Briefly report in Simplified Chinese only:',
    errors: {
      missingKey: 'Cloudflare Pages 环境变量（GEMINI_API_KEY）未设置。请在 Cloudflare 控制台的 Variables and Secrets 中添加。',
      invalidJson: '请求不是有效的 JSON 格式。',
      invalidAudio: '需要有效的音频文件（最大 9MB）。',
      unsupportedFormat: '不支持的音频格式。请使用 WAV、WebM、MP3、OGG 或 MP4 音频。',
      permissionDenied: 'Gemini API 密钥权限无效。请检查 Cloudflare Pages 环境变量 GEMINI_API_KEY。',
      rateLimited: '请求次数超出限制。请稍后再试。',
      timeout: '语音分析服务器响应缓慢。请稍后再试。',
      modelNotFound: '未找到请求的 AI 模型。请检查服务器模型设置。',
      generic: '语音分析过程中出现问题。请稍后再试。',
    },
  },
};



interface AnalyzeRequestBody {
  audioBase64?: unknown;
  mimeType?: unknown;
  catName?: unknown;
  contextTag?: unknown;
  catProfile?: {
    ageYears?: unknown;
    gender?: unknown;
    personality?: unknown;
    vocalHabit?: unknown;
    healthNotes?: unknown;
  };
  catBaseline?: {
    logCount?: unknown;
    avgDominantHz?: unknown;
    avgDurationSec?: unknown;
    topEmotionLabel?: unknown;
  };
  language?: unknown;
  acoustics?: {
    dominantHz?: unknown;
    pitchVariance?: unknown;
    durationSec?: unknown;
    rmsEnergy?: unknown;
    repetitionCount?: unknown;
    averageIntervalSec?: unknown;
    pitchContour?: unknown;
    volumeTrend?: unknown;
  };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('MISSING_GEMINI_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    next();
  });

  if (!IS_PROD) {
    app.use((_req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      next();
    });
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/analyze-cat-sound', async (req, res) => {
    let errorLanguage: OutputLanguage = 'ko';
    try {
      const body = (req.body || {}) as AnalyzeRequestBody;
      const outputLanguage = normalizeOutputLanguage(body.language);
      errorLanguage = outputLanguage;
      const L = FALLBACK_TEXT[outputLanguage];
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const rawMimeType = typeof body.mimeType === 'string' ? body.mimeType.split(';')[0].trim().toLowerCase() : '';
      const catName = typeof body.catName === 'string' && body.catName.trim() ? body.catName.trim().slice(0, 40) : '우리 고양이';
      const contextTag = typeof body.contextTag === 'string' ? body.contextTag.trim().slice(0, 40) : '일상';

      if (!audioBase64 || audioBase64.length > 12_000_000) {
        return res.status(400).json({ error: L.errors.invalidAudio });
      }
      if (!ALLOWED_AUDIO_MIME_TYPES.has(rawMimeType)) {
        return res.status(400).json({ error: L.errors.unsupportedFormat });
      }

      const dominantHz = Number(body.acoustics?.dominantHz) || 480;
      const pitchVariance = Number(body.acoustics?.pitchVariance) || 45;
      const durationSec = Number(body.acoustics?.durationSec) || 1.2;
      const rmsEnergy = Number(body.acoustics?.rmsEnergy) || 0.25;
      const repetitionCount = Math.max(1, Math.round(Number(body.acoustics?.repetitionCount) || 1));
      const averageIntervalSec = Number(body.acoustics?.averageIntervalSec) || 0;
      const pitchContour =
        typeof body.acoustics?.pitchContour === 'string' && body.acoustics.pitchContour
          ? body.acoustics.pitchContour.slice(0, 40)
          : '일정한 톤';
      const volumeTrend =
        typeof body.acoustics?.volumeTrend === 'string' && body.acoustics.volumeTrend
          ? body.acoustics.volumeTrend.slice(0, 40)
          : '비교적 일정함';

      const profileSummary = body.catProfile
        ? `나이 ${Number(body.catProfile.ageYears ?? 0)}세, 성별 ${
            body.catProfile.gender === 'male'
              ? '수컷'
              : body.catProfile.gender === 'female'
                ? '암컷'
                : '미상'
          }, 평소 성격: ${String(body.catProfile.personality || '기록 없음').slice(0, 60)}, 울음 습관: ${String(
            body.catProfile.vocalHabit || '기록 없음'
          ).slice(0, 60)}${
            body.catProfile.healthNotes
              ? `, 특이사항: ${String(body.catProfile.healthNotes).slice(0, 120)}`
              : ''
          }`
        : '등록된 개별 프로필 없음';

      const baselineCount = Number(body.catBaseline?.logCount) || 0;
      const baselineSummary =
        baselineCount >= 2
          ? `보호자 저장 기록 ${baselineCount}건 기준 평균 주 주파수 ${Math.round(
              Number(body.catBaseline?.avgDominantHz) || 480
            )} Hz, 평균 길이 ${Number(body.catBaseline?.avgDurationSec || 1.2).toFixed(
              1
            )}초, 주된 감정: ${String(body.catBaseline?.topEmotionLabel || '기록 분석 중').slice(0, 40)}`
          : '비교할 과거 기록이 아직 충분하지 않음 (단일 녹음 기준 해석)';

      const ai = getGeminiClient();

      // Stage 1: Acoustic event & interference screening (NOT speech-to-cat translation)
      let audioObservation = '';
      try {
        const transcribePromise = ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: rawMimeType,
                  data: audioBase64,
                },
              },
              {
                text: `Do NOT translate animal sounds into human words. ${L.audioInspectInstruction} (1) whether a cat vocalization is clearly audible, (2) whether human speech, TV/music, background noise, or silence dominates, and (3) simple acoustic tone quality.`,
              },
            ],
          },
        });
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('AUDIO_INSPECT_TIMEOUT')), 3500)
        );
        const transcribeRes = await Promise.race([transcribePromise, timeoutPromise]);
        audioObservation = (transcribeRes.text ?? '').trim().slice(0, 400);
      } catch (audioErr) {
        const errStatus = (audioErr as { status?: number })?.status;
        const errMsg = audioErr instanceof Error ? audioErr.message : String(audioErr);
        if (
          errStatus === 403 ||
          errStatus === 429 ||
          errMsg.includes('PERMISSION_DENIED') ||
          errMsg.includes('API_KEY_INVALID') ||
          errMsg.includes('RESOURCE_EXHAUSTED')
        ) {
          throw audioErr;
        }
        console.warn('Audio screen step fallback:', errMsg);
      }

      // Stage 2: Grounded Acoustic Analysis -> Emotion Estimation -> Situation Interpretation -> Guardian Advice
      const promptText = `당신은 반려묘 음향학 및 행동학 전문가입니다.
반드시 [고양이 소리 → 실측 음향 분석 → 감정 신호 추정 → 상황 해석 → 보호자 확인 및 조언] 순서의 신뢰 기반 분석 원칙을 따르세요.
과장된 1인칭 창작이나 근거 없는 단정을 피하고, 음향 특징에서 알 수 있는 것과 보호자가 추가로 확인해야 할 것을 명확히 구분하세요.

[반려묘 및 상황 정보]
- 이름: ${catName}
- 녹음 상황 태그: ${contextTag}
- 개별 프로필: ${profileSummary}
- 평소 기록 기준: ${baselineSummary}

[실측 음향 특징 (Web Audio DSP 추출값)]
- 주 주파수 (Dominant Pitch): ${Math.round(dominantHz)} Hz
- 음높이 변동성 (Pitch Variance): ${Math.round(pitchVariance)} Hz (${pitchContour})
- 전체 발성 길이 (Duration): ${durationSec.toFixed(2)} 초
- 반복 횟수 (Vocal Bursts): ${repetitionCount} 회
- 평균 울음 간격: ${repetitionCount > 1 ? `${averageIntervalSec.toFixed(2)} 초` : '단일 발성'}
- 음량 변화 흐름: ${volumeTrend} (RMS 에너지 ${rmsEnergy.toFixed(3)})
- 소리 유형·잡음 판별 결과: ${audioObservation || '비언어적 발성 파형 (DSP 실측값 기반 비교)'}

[고양이 울음소리 기준 데이터베이스 (8종)]
${JSON.stringify(VOCAL_DB_SUMMARY, null, 2)}

지침:
1. 실측 주파수, 반복 횟수, 음높이/음량 변화, 간격을 기준으로 가장 근접한 기준 패턴 ID(matchedPatternId) 1개와 유사도 상위 3개(secondaryPatterns)를 고르세요.
2. 소리 유형 판별에서 사람의 말소리, TV/배경 소음 위주이거나 무음(RMS < 0.005)이면 isCatSound를 false로 설정하고, 감정 신호는 '추가 확인 필요' 또는 '뚜렷한 근거 없음'으로 솔직하게 표기하세요. 실제 고양이 울음 또는 테스트용 합성음이면 isCatSound를 true로 설정하세요.
3. headlineMessage는 핵심 추정 신호를 한 줄로 요약하세요 (예: "관심을 가져주세요!", "식사나 간식을 요청하는 신호일 가능성", "주변 변화로 긴장했을 수 있어요").
4. situationInterpretation은 "실측 특징 → 추정 의미 → 어떤 상황일 가능성" 형태로 1~2문장으로 설명하세요 (예: "짧고 반복적인 울음소리가 나타납니다. 보호자를 향해 울고 있다면 먹이나 관심을 요구하는 행동일 가능성이 있습니다.").
5. emotionSignals는 반드시 3개 항목으로 작성하며, 각 항목의 level은 '높음', '보통', '추가 확인 필요', '뚜렷한 근거 없음' 중 하나만 사용하세요 (예: 관심 요구 가능성: 높음, 불안 신호: 추가 확인 필요, 경계 신호: 뚜렷한 근거 없음).
6. guardianChecks는 음향만으로 확정할 수 없으므로 보호자가 눈으로 확인해야 할 사항 2~3가지를 질문/체크 형태로 작성하세요.
7. translation은 일지/공유 카드용 한 줄 요약 메시지로 작성하고, actionGuide(구체적 조언 3가지)와 avoidTip(피해야 할 행동 1가지)을 자연스러운 한국어로 작성하세요.${OUTPUT_LANGUAGE_INSTRUCTIONS[outputLanguage]}`;

      const schemaConfig = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isCatSound: { type: Type.BOOLEAN },
            detectedSoundDescription: { type: Type.STRING },
            emotionKey: {
              type: Type.STRING,
              enum: ['affection', 'hunger', 'play', 'anxiety', 'distress', 'curiosity', 'demand'],
            },
            emotionLabel: { type: Type.STRING },
            matchedPatternId: { type: Type.STRING },
            matchedPatternName: { type: Type.STRING },
            similarityScore: { type: Type.INTEGER },
            secondaryPatterns: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  patternId: { type: Type.STRING },
                  patternName: { type: Type.STRING },
                  similarity: { type: Type.INTEGER },
                },
                required: ['patternId', 'patternName', 'similarity'],
              },
            },
            headlineMessage: { type: Type.STRING },
            situationInterpretation: { type: Type.STRING },
            emotionSignals: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  level: {
                    type: Type.STRING,
                    enum: ['높음', '보통', '추가 확인 필요', '뚜렷한 근거 없음'],
                  },
                },
                required: ['label', 'level'],
              },
            },
            guardianChecks: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            translation: { type: Type.STRING },
            acousticComparison: { type: Type.STRING },
            actionGuide: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            avoidTip: { type: Type.STRING },
          },
          required: [
            'isCatSound',
            'detectedSoundDescription',
            'emotionKey',
            'emotionLabel',
            'matchedPatternId',
            'matchedPatternName',
            'similarityScore',
            'secondaryPatterns',
            'headlineMessage',
            'situationInterpretation',
            'emotionSignals',
            'guardianChecks',
            'translation',
            'acousticComparison',
            'actionGuide',
            'avoidTip',
          ],
        },
      };

      const callWithRetryAndFallback = async () => {
        const modelsToTry: Array<{ model: string; thinkingLevel: ThinkingLevel; timeoutMs: number }> = [
          { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, timeoutMs: 7500 },
          { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 8500 },
          { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 8500 },
        ];

        let lastErr: unknown;
        for (let i = 0; i < modelsToTry.length; i++) {
          const candidate = modelsToTry[i];
          try {
            return await Promise.race([
              ai.models.generateContent({
                model: candidate.model,
                contents: promptText,
                config: {
                  ...schemaConfig,
                  thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
                },
              }),
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('ANALYZE_TIMEOUT')), candidate.timeoutMs)
              ),
            ]);
          } catch (err) {
            lastErr = err;
            const st = (err as { status?: number })?.status;
            const msg = err instanceof Error ? err.message : String(err);
            const isTransient = st === 503 || st === 500 || msg === 'ANALYZE_TIMEOUT';
            if (isTransient && i < modelsToTry.length - 1) {
              await new Promise((r) => setTimeout(r, 250 * (i + 1)));
              continue;
            }
            throw err;
          }
        }
        throw lastErr;
      };

      const response = await callWithRetryAndFallback();

      const rawText = (response.text ?? '').trim();
      const cleanedJson = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      let parsed: Record<string, unknown> = {};
      if (cleanedJson) {
        try {
          parsed = JSON.parse(cleanedJson) as Record<string, unknown>;
        } catch {
          console.warn('Malformed JSON from model, raw length:', cleanedJson.length);
          parsed = {};
        }
      }

      // Normalize matchedPatternId to valid DB ID
      const matchedIdRaw = typeof parsed.matchedPatternId === 'string' ? parsed.matchedPatternId : '';
      const safePatternId = VALID_PATTERN_IDS.has(matchedIdRaw)
        ? matchedIdRaw
        : 'food_solicitation';
      const dbEntry = VOCAL_DB_SUMMARY.find((item) => item.id === safePatternId) || VOCAL_DB_SUMMARY[1];

      const VALID_SIGNAL_LEVELS = new Set(['높음', '보통', '추가 확인 필요', '뚜렷한 근거 없음']);
      const normalizedSignals = Array.isArray(parsed.emotionSignals)
        ? parsed.emotionSignals
            .slice(0, 3)
            .map((item: unknown) => {
              const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
              const lvl = String(obj.level || '추가 확인 필요');
              return {
                label: String(obj.label || '감정 신호').slice(0, 40),
                level: VALID_SIGNAL_LEVELS.has(lvl) ? lvl : '추가 확인 필요',
              };
            })
        : L.signals.map((item) => ({ label: item.label, level: item.level }));

      const normalizedChecks =
        Array.isArray(parsed.guardianChecks) && parsed.guardianChecks.length > 0
          ? parsed.guardianChecks.slice(0, 4).map((c: unknown) => String(c).slice(0, 160))
          : L.checks;

      return res.json({
        isCatSound: parsed.isCatSound !== undefined ? Boolean(parsed.isCatSound) : true,
        detectedSoundDescription: String(parsed.detectedSoundDescription || '').slice(0, 200),
        emotionKey: parsed.emotionKey || dbEntry.emotionKey,
        emotionLabel: String(parsed.emotionLabel || L.emotionLabel).slice(0, 40),
        matchedPatternId: safePatternId,
        matchedPatternName: String(parsed.matchedPatternName || dbEntry.name).slice(0, 80),
        similarityScore: Math.min(100, Math.max(0, Math.round(Number(parsed.similarityScore) || 75))),
        secondaryPatterns: Array.isArray(parsed.secondaryPatterns) ? parsed.secondaryPatterns.slice(0, 3) : [],
        headlineMessage: String(
          parsed.headlineMessage || parsed.translation || L.headline
        ).slice(0, 140),
        situationInterpretation: String(
          parsed.situationInterpretation || L.situation(pitchContour, contextTag)
        ).slice(0, 400),
        emotionSignals: normalizedSignals,
        guardianChecks: normalizedChecks,
        translation: String(
          parsed.translation || parsed.headlineMessage || L.translation
        ).slice(0, 300),
        acousticComparison: String(parsed.acousticComparison || '').slice(0, 320),
        actionGuide: Array.isArray(parsed.actionGuide) && parsed.actionGuide.length > 0
          ? parsed.actionGuide.slice(0, 4).map((step: unknown) => String(step).slice(0, 160))
          : L.actionGuide,
        avoidTip: String(parsed.avoidTip || L.avoidTip).slice(0, 200),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const status = (error as { status?: number })?.status;
      console.error('Error in /api/analyze-cat-sound:', status, message);
      const L = FALLBACK_TEXT[errorLanguage];

      if (message === 'MISSING_GEMINI_API_KEY') {
        return res.status(500).json({
          error: L.errors.missingKey,
        });
      }
      if (status === 403 || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
        return res.status(500).json({
          error: L.errors.permissionDenied,
        });
      }
      if (status === 429 || message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        return res.status(429).json({
          error: L.errors.rateLimited,
        });
      }
      if (status === 503 || message === 'ANALYZE_TIMEOUT') {
        return res.status(500).json({
          error: L.errors.timeout,
        });
      }
      if (status === 404 || message.includes('NOT_FOUND')) {
        return res.status(500).json({
          error: L.errors.modelNotFound,
        });
      }
      return res.status(500).json({
        error: `${L.errors.generic} (${status ? `HTTP ${status}` : 'server error'})`,
      });
    }
  });

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const errObj = err as { status?: number; type?: string; message?: string };
    const statusCode = errObj?.status && errObj.status >= 400 ? errObj.status : 400;
    if (errObj?.type === 'entity.too.large') {
      return res.status(413).json({ error: '오디오 파일 크기가 너무 큽니다. 15초 이내로 녹음해 주세요.' });
    }
    return res.status(statusCode).json({ error: '요청을 처리하는 중 오류가 발생했습니다.' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
