import React, { useMemo, useState } from 'react';
import { Volume2, Play, AudioWaveform } from 'lucide-react';
import type { EmotionKey, VocalPattern } from '../types';
import { CAT_VOCAL_DATABASE, EMOTION_STYLES } from '../data/catVocalDatabase';
import { playPatternPreview } from '../utils/audioAnalyzer';

interface VocalDatabaseViewProps {
  onTestPatternInStudio: (pattern: VocalPattern) => void;
}

const FILTER_OPTIONS: { key: 'all' | EmotionKey; label: string }[] = [
  { key: 'all', label: '전체 패턴' },
  { key: 'affection', label: '애정 · 기쁨' },
  { key: 'hunger', label: '배고픔' },
  { key: 'play', label: '놀이' },
  { key: 'curiosity', label: '탐색 · 사냥' },
  { key: 'demand', label: '요구' },
  { key: 'anxiety', label: '불안 · 경계' },
  { key: 'distress', label: '불편 · 주의' },
];

export const VocalDatabaseView: React.FC<VocalDatabaseViewProps> = ({
  onTestPatternInStudio,
}) => {
  const [filter, setFilter] = useState<'all' | EmotionKey>('all');
  const [playingId, setPlayingId] = useState<string | null>(null);

  const filteredPatterns = useMemo(() => {
    if (filter === 'all') return CAT_VOCAL_DATABASE;
    return CAT_VOCAL_DATABASE.filter((item) => item.emotionKey === filter);
  }, [filter]);

  async function handlePreview(pattern: VocalPattern) {
    setPlayingId(pattern.id);
    try {
      await playPatternPreview(pattern);
    } finally {
      window.setTimeout(() => {
        setPlayingId((prev) => (prev === pattern.id ? null : prev));
      }, Math.round(pattern.synthProfile.durationSec * 1000));
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#EADFD4]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#3D2E28]">
            고양이 울음소리 비교 데이터베이스
          </h1>
          <p className="text-sm text-[#6E5C54] mt-1.5 max-w-2xl">
            녹음된 소리의 주파수(Hz), 지속 시간, 억양 리듬과 대조되는 8가지 대표 반려묘 발성 기준입니다.
          </p>
        </div>
        <span className="font-mono-tabular text-xs text-[#6E5C54] whitespace-nowrap">
          등록 기준 패턴 {filteredPatterns.length}종 / 총 {CAT_VOCAL_DATABASE.length}종
        </span>
      </div>

      {/* Filter Bar (Interactive Buttons) */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-[#F7EFE7] rounded-2xl w-fit border border-[#EADFD4]">
        {FILTER_OPTIONS.map((opt) => {
          const active = filter === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => setFilter(opt.key)}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-white text-[#3D2E28] shadow-xs border border-[#EADFD4]'
                  : 'text-[#6E5C54] hover:text-[#3D2E28]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Pattern Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {filteredPatterns.map((pattern) => {
          const style = EMOTION_STYLES[pattern.emotionKey];
          const isPlaying = playingId === pattern.id;

          return (
            <article
              key={pattern.id}
              className="bg-white border border-[#EADFD4] rounded-3xl overflow-hidden flex flex-col justify-between"
            >
              <div>
                {/* Header Strip with optional portrait or pastel SVG contour */}
                <div
                  className="p-6 flex items-center gap-4 border-b border-[#EADFD4]"
                  style={{ backgroundColor: style.pastelBg }}
                >
                  <div
                    className="w-16 h-16 rounded-2xl overflow-hidden shrink-0 border flex items-center justify-center bg-white/80"
                    style={{ borderColor: style.pastelBorder }}
                  >
                    {pattern.imageUrl ? (
                      <img
                        src={pattern.imageUrl}
                        alt={pattern.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <AudioWaveform
                        className="w-7 h-7"
                        style={{ color: style.accentHex }}
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs mb-1" style={{ color: style.textHex }}>
                      <span>{pattern.emotionLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        {pattern.freqRangeHz[0]}–{pattern.freqRangeHz[1]} Hz
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        {pattern.typicalDurationSec[0]}–{pattern.typicalDurationSec[1]}초
                      </span>
                    </div>
                    <h2 className="text-lg font-semibold text-[#3D2E28] truncate">
                      {pattern.name}
                    </h2>
                    <p className="text-xs text-[#6E5C54]">{pattern.cadence}</p>
                  </div>
                </div>

                {/* Details */}
                <div className="p-6 space-y-4">
                  <div>
                    <h3 className="text-xs font-medium text-[#6E5C54] mb-1">음향 특징</h3>
                    <p className="text-sm text-[#3D2E28] leading-relaxed">
                      {pattern.acousticTraits}
                    </p>
                  </div>

                  <div>
                    <h3 className="text-xs font-medium text-[#6E5C54] mb-1">고양이의 의도</h3>
                    <p className="text-sm text-[#3D2E28] leading-relaxed">
                      {pattern.meaning}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#EADFD4]">
                    <h3 className="text-xs font-medium text-[#6E5C54] mb-1.5">
                      권장 집사 대응
                    </h3>
                    <p className="text-sm text-[#3D2E28] leading-relaxed">
                      {pattern.defaultGuide[0]}
                    </p>
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 bg-[#FDF9F5] border-t border-[#EADFD4] flex flex-wrap items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => void handlePreview(pattern)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-white border border-[#EADFD4] text-xs font-medium text-[#3D2E28] hover:bg-[#F7EFE7] flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Volume2 className="w-4 h-4 text-[#D97757]" />
                  {isPlaying ? '재생 중...' : '기준 소리 듣기'}
                </button>

                <button
                  type="button"
                  onClick={() => onTestPatternInStudio(pattern)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  이 패턴으로 분석 테스트
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
