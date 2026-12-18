export type EmotionKey =
  | 'affection'
  | 'hunger'
  | 'play'
  | 'anxiety'
  | 'distress'
  | 'curiosity'
  | 'demand';

export type AppTab =
  | 'studio'
  | 'database'
  | 'journal'
  | 'alerts'
  | 'community'
  | 'guide'
  | 'about'
  | 'privacy'
  | 'terms'
  | 'promo';

export interface VocalPattern {
  id: string;
  name: string;
  englishName: string;
  emotionKey: EmotionKey;
  emotionLabel: string;
  freqRangeHz: [number, number];
  typicalDurationSec: [number, number];
  cadence: string;
  acousticTraits: string;
  meaning: string;
  defaultGuide: string[];
  avoidTip: string;
  pastelBg: string;
  pastelBorder: string;
  accentHex: string;
  imageUrl?: string;
  sampleMp3Url?: string;
  synthProfile: {
    startHz: number;
    peakHz: number;
    endHz: number;
    durationSec: number;
    modulationHz: number;
    pulses: number;
  };
}

export type EmotionSignalLevel = '높음' | '보통' | '추가 확인 필요' | '뚜렷한 근거 없음';

export interface EmotionSignalItem {
  label: string;
  level: EmotionSignalLevel;
}

export interface AcousticFeatures {
  dominantHz: number;
  pitchVariance: number;
  durationSec: number;
  rmsEnergy: number;
  repetitionCount: number;
  averageIntervalSec: number;
  pitchContour: string;
  volumeTrend: string;
  waveformBars: number[];
  spectrumBands: number[];
}

export interface SecondaryPatternMatch {
  patternId: string;
  patternName: string;
  similarity: number;
}

export interface AnalysisResult {
  isCatSound: boolean;
  detectedSoundDescription: string;
  emotionKey: EmotionKey;
  emotionLabel: string;
  matchedPatternId: string;
  matchedPatternName: string;
  similarityScore: number;
  secondaryPatterns: SecondaryPatternMatch[];
  headlineMessage: string;
  situationInterpretation: string;
  emotionSignals: EmotionSignalItem[];
  guardianChecks: string[];
  translation: string;
  acousticComparison: string;
  actionGuide: string[];
  avoidTip: string;
  acoustics: AcousticFeatures;
  audioUrl?: string;
  audioDataUrl?: string;
  contextTag: string;
  catId?: string;
  catName: string;
}

export interface CatProfile {
  id: string;
  userId: string;
  name: string;
  ageYears: number;
  gender: 'male' | 'female' | 'unknown';
  personality: string;
  vocalHabit: string;
  healthNotes: string;
  createdAtMs: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  catName: string;
  catBreed?: string;
  catAgeMonths?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AlertSettings {
  userId: string;
  dailyThreshold: number;
  anxietyBurstThreshold: number;
  nightAlertEnabled: boolean;
  nightStartHour: number;
  nightEndHour: number;
  browserNotifyEnabled: boolean;
  updatedAt?: unknown;
}

export interface SoundLogItem {
  id: string;
  userId: string;
  catId?: string;
  catName: string;
  emotionKey: EmotionKey;
  emotionLabel: string;
  matchedPatternId: string;
  matchedPatternName: string;
  confidence: number;
  dominantHz: number;
  durationSec: number;
  translation: string;
  actionGuide: string[];
  avoidTip: string;
  contextTag: string;
  guardianNote: string;
  guideCompleted: boolean;
  isFavorite: boolean;
  isShared: boolean;
  recordedHour: number;
  audioDataUrl?: string;
  repetitionCount?: number;
  averageIntervalSec?: number;
  pitchContour?: string;
  volumeTrend?: string;
  situationInterpretation?: string;
  emotionSignals?: EmotionSignalItem[];
  guardianChecks?: string[];
  createdAtMs: number;
}

export interface CommunityPostItem {
  id: string;
  authorId: string;
  authorName: string;
  catName: string;
  emotionKey: EmotionKey;
  emotionLabel: string;
  matchedPatternId: string;
  matchedPatternName: string;
  dominantHz: number;
  durationSec: number;
  translation: string;
  story: string;
  likesCount: number;
  commentsCount: number;
  lastCommentId?: string;
  visibility: 'public';
  audioDataUrl?: string;
  createdAtMs: number;
}

export interface PostCommentItem {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  postVisibility: 'public';
  createdAtMs: number;
}
