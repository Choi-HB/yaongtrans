export type EmotionKey =
  | 'affection'
  | 'hunger'
  | 'play'
  | 'anxiety'
  | 'distress'
  | 'curiosity'
  | 'demand';

export type AppTab = 'studio' | 'database' | 'journal' | 'alerts' | 'community';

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
  synthProfile: {
    startHz: number;
    peakHz: number;
    endHz: number;
    durationSec: number;
    modulationHz: number;
    pulses: number;
  };
}

export interface AcousticFeatures {
  dominantHz: number;
  pitchVariance: number;
  durationSec: number;
  rmsEnergy: number;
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
  translation: string;
  acousticComparison: string;
  actionGuide: string[];
  avoidTip: string;
  acoustics: AcousticFeatures;
  audioUrl?: string;
  audioDataUrl?: string;
  contextTag: string;
  catName: string;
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
  isShared: boolean;
  recordedHour: number;
  audioDataUrl?: string;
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
