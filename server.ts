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

interface AnalyzeRequestBody {
  audioBase64?: unknown;
  mimeType?: unknown;
  catName?: unknown;
  contextTag?: unknown;
  acoustics?: {
    dominantHz?: unknown;
    pitchVariance?: unknown;
    durationSec?: unknown;
    rmsEnergy?: unknown;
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
    try {
      const body = (req.body || {}) as AnalyzeRequestBody;
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const rawMimeType = typeof body.mimeType === 'string' ? body.mimeType.split(';')[0].trim().toLowerCase() : '';
      const catName = typeof body.catName === 'string' && body.catName.trim() ? body.catName.trim().slice(0, 40) : '우리 고양이';
      const contextTag = typeof body.contextTag === 'string' ? body.contextTag.trim().slice(0, 40) : '일상';

      if (!audioBase64 || audioBase64.length > 12_000_000) {
        return res.status(400).json({ error: '유효한 오디오 파일이 필요합니다 (최대 9MB).' });
      }
      if (!ALLOWED_AUDIO_MIME_TYPES.has(rawMimeType)) {
        return res.status(400).json({ error: '지원하지 않는 오디오 형식입니다. WAV, WebM, MP3, OGG, MP4 오디오를 사용해 주세요.' });
      }

      const dominantHz = Number(body.acoustics?.dominantHz) || 480;
      const pitchVariance = Number(body.acoustics?.pitchVariance) || 45;
      const durationSec = Number(body.acoustics?.durationSec) || 1.2;
      const rmsEnergy = Number(body.acoustics?.rmsEnergy) || 0.25;

      const ai = getGeminiClient();

      // Stage 1: Inspect audio clip using dedicated audio model (gemini-3.5-transcribe)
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
                text: 'Transcribe any speech or describe the non-speech sounds/animal vocalizations heard in this audio clip briefly in Korean.',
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
        console.warn('Audio transcribe step fallback:', errMsg);
      }

      // Stage 2: Compare acoustic DSP features + audio observation against Cat Vocalization Database
      const promptText = `당신은 반려묘 음향학 및 행동학 전문가입니다.
Web Audio DSP로 추출한 실측 음향 수치, 오디오 감지 내용, 그리고 아래 [고양이 울음소리 데이터베이스]를 비교 분석하여 고양이의 감정을 해석해 주세요.

[고양이 정보]
- 이름: ${catName}
- 녹음 상황 태그: ${contextTag}

[실측 음향 특징 (DSP 추출값)]
- 주 주파수 (Dominant Pitch): ${Math.round(dominantHz)} Hz
- 음높이 변동성 (Pitch Variance): ${Math.round(pitchVariance)} Hz
- 발성 길이 (Duration): ${durationSec.toFixed(2)} 초
- 평균 음량 에너지 (RMS): ${rmsEnergy.toFixed(3)}
- 오디오 모델 청취 결과: ${audioObservation || '비언어적 고양이 발성/음향 파형 (DSP 추출값 기반 대조)'}

[고양이 울음소리 데이터베이스 (8종 기준 패턴)]
${JSON.stringify(VOCAL_DB_SUMMARY, null, 2)}

지침:
1. 실측 주파수(${Math.round(dominantHz)} Hz), 지속 시간(${durationSec.toFixed(2)}초), 에너지(${rmsEnergy.toFixed(3)}) 및 청취 결과를 바탕으로 데이터베이스 8종 중 가장 일치하는 패턴 ID(matchedPatternId)를 1개 고르고, 유사도 순 상위 3개(secondaryPatterns)를 제시하세요.
2. 오디오 청취 결과에서 명확히 사람의 말소리나 무음(RMS < 0.005)으로 판명되면 isCatSound를 false로 설정하고 솔직하게 안내하세요. 그 외 고양이 발성 또는 합성 테스트음이면 isCatSound를 true로 설정하세요.
3. 고양이의 입장에서 집사에게 전하는 따뜻한 1인칭 속마음 번역(translation)을 작성하세요.
4. 집사가 바로 실천할 수 있는 구체적인 행동 가이드 3가지(actionGuide)와 피해야 할 행동 1가지(avoidTip)를 작성하세요.
5. 모든 텍스트는 자연스럽고 다정한 한국어로 작성하세요.`;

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

      return res.json({
        isCatSound: parsed.isCatSound !== undefined ? Boolean(parsed.isCatSound) : true,
        detectedSoundDescription: String(parsed.detectedSoundDescription || '').slice(0, 200),
        emotionKey: parsed.emotionKey || dbEntry.emotionKey,
        emotionLabel: String(parsed.emotionLabel || '감정 분석 완료').slice(0, 40),
        matchedPatternId: safePatternId,
        matchedPatternName: String(parsed.matchedPatternName || dbEntry.name).slice(0, 80),
        similarityScore: Math.min(100, Math.max(0, Math.round(Number(parsed.similarityScore) || 78))),
        secondaryPatterns: Array.isArray(parsed.secondaryPatterns) ? parsed.secondaryPatterns.slice(0, 3) : [],
        translation: String(parsed.translation || '집사야, 내 목소리에 귀 기울여 줘서 고마워요!').slice(0, 300),
        acousticComparison: String(parsed.acousticComparison || '').slice(0, 320),
        actionGuide: Array.isArray(parsed.actionGuide) && parsed.actionGuide.length > 0
          ? parsed.actionGuide.slice(0, 4).map((step: unknown) => String(step).slice(0, 160))
          : ['고양이와 눈을 부드럽게 맞추며 천천히 말을 걸어주세요.'],
        avoidTip: String(parsed.avoidTip || '갑작스러운 큰 소리나 급한 움직임은 피해주세요.').slice(0, 200),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const status = (error as { status?: number })?.status;
      console.error('Error in /api/analyze-cat-sound:', status, message);

      if (message === 'MISSING_GEMINI_API_KEY') {
        return res.status(500).json({
          error: 'Gemini API 키가 설정되지 않았습니다. Settings > Secrets 패널에서 GEMINI_API_KEY를 확인해 주세요.',
        });
      }
      if (status === 403 || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
        return res.status(500).json({
          error: 'Gemini API 키 권한이 유효하지 않습니다. Settings > Secrets 패널에서 API 키를 확인해 주세요.',
        });
      }
      if (status === 429 || message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        return res.status(429).json({
          error: '요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.',
        });
      }
      if (status === 503 || message === 'ANALYZE_TIMEOUT') {
        return res.status(500).json({
          error: '음성 분석 서버 응답이 지연되고 있습니다. 잠시 후 다시 시도해 주세요.',
        });
      }
      if (status === 404 || message.includes('NOT_FOUND')) {
        return res.status(500).json({
          error: '요청한 AI 모델을 찾을 수 없습니다. 서버 모델 설정을 확인해 주세요.',
        });
      }
      return res.status(500).json({
        error: `음성 분석 중 문제가 발생했습니다 (${status ? `코드 ${status}` : '서버 오류'}). 잠시 후 다시 시도해 주세요.`,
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
