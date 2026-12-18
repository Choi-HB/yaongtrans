import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, Play, AudioWaveform, Download } from 'lucide-react';
import type { EmotionKey, VocalPattern } from '../types';
import { CAT_VOCAL_DATABASE, EMOTION_STYLES } from '../data/catVocalDatabase';
import {
  fetchPatternAudioBlob,
  getPatternMp3BlobSync,
  getPatternMp3BytesSync,
  playPatternPreview,
} from '../utils/audioAnalyzer';
import { buildStoreZipBlob } from '../utils/zipBuilder';
import { useI18n } from '../i18n';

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
  const { t } = useI18n();
  const [filter, setFilter] = useState<'all' | EmotionKey>('all');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [downloadingAll, setDownloadingAll] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
        activeAudioRef.current = null;
      }
    };
  }, []);

  const filteredPatterns = useMemo(() => {
    if (filter === 'all') return CAT_VOCAL_DATABASE;
    return CAT_VOCAL_DATABASE.filter((item) => item.emotionKey === filter);
  }, [filter]);

  async function handlePreview(pattern: VocalPattern) {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    if (playingId === pattern.id) {
      setPlayingId(null);
      return;
    }
    setPlayingId(pattern.id);
    try {
      const audio = await playPatternPreview(pattern, () => {
        setPlayingId((prev) => (prev === pattern.id ? null : prev));
        if (activeAudioRef.current === audio) {
          activeAudioRef.current = null;
        }
      });
      activeAudioRef.current = audio;
    } catch {
      setPlayingId((prev) => (prev === pattern.id ? null : prev));
    }
  }

  function triggerBlobDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function handleDownloadSingleMp3(pattern: VocalPattern) {
    if (downloadingId === pattern.id) return;
    const syncBlob = getPatternMp3BlobSync(pattern.id);
    if (syncBlob) {
      triggerBlobDownload(syncBlob, `${pattern.id}.mp3`);
      return;
    }

    setDownloadingId(pattern.id);
    void fetchPatternAudioBlob(pattern)
      .then((blob) => {
        triggerBlobDownload(blob, `${pattern.id}.mp3`);
      })
      .finally(() => {
        setDownloadingId((prev) => (prev === pattern.id ? null : prev));
      });
  }

  function handleDownloadAllMp3() {
    if (downloadingAll) return;
    const syncEntries = CAT_VOCAL_DATABASE.map((pattern) => {
      const data = getPatternMp3BytesSync(pattern.id);
      return data ? { name: `${pattern.id}.mp3`, data } : null;
    });

    if (syncEntries.every((item): item is { name: string; data: Uint8Array } => item !== null)) {
      const zipBlob = buildStoreZipBlob(syncEntries);
      triggerBlobDownload(zipBlob, 'yaong_cat_sounds_8.zip');
      return;
    }

    setDownloadingAll(true);
    void Promise.all(
      CAT_VOCAL_DATABASE.map(async (pattern) => {
        const syncBytes = getPatternMp3BytesSync(pattern.id);
        if (syncBytes) {
          return { name: `${pattern.id}.mp3`, data: syncBytes };
        }
        const fallbackBlob = await fetchPatternAudioBlob(pattern);
        const buf = new Uint8Array(await fallbackBlob.arrayBuffer());
        return { name: `${pattern.id}.mp3`, data: buf };
      })
    )
      .then((entries) => {
        const zipBlob = buildStoreZipBlob(entries);
        triggerBlobDownload(zipBlob, 'yaong_cat_sounds_8.zip');
      })
      .finally(() => {
        setDownloadingAll(false);
      });
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#EADFD4]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#3D2E28]">
            {t('고양이 울음소리 비교 데이터베이스')}
          </h1>
          <p className="text-sm text-[#6E5C54] mt-1.5 max-w-2xl">
            {t('녹음된 소리의 주파수(Hz), 지속 시간, 억양 리듬과 대조되는 8가지 대표 반려묘 발성 기준과 상황별 MP3 음원입니다.')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <span className="font-mono-tabular text-xs text-[#6E5C54] whitespace-nowrap">
            {t('등록 기준 패턴 {filtered}종 / 총 {total}종', { filtered: filteredPatterns.length, total: CAT_VOCAL_DATABASE.length })}
          </span>
          <button
            type="button"
            disabled={downloadingAll}
            onClick={() => void handleDownloadAllMp3()}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-white hover:bg-[#F7EFE7] border border-[#EADFD4] text-xs font-medium text-[#3D2E28] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#D97757]" />
            {downloadingAll ? t('ZIP 생성 중...') : t('8종 MP3 한 번에 받기 (ZIP)')}
          </button>
        </div>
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
              {t(opt.label)}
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
                        alt={t(pattern.name)}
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
                      <span>{t(pattern.emotionLabel)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        {pattern.freqRangeHz[0]}–{pattern.freqRangeHz[1]} Hz
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        {t('{min}–{max}초', { min: pattern.typicalDurationSec[0], max: pattern.typicalDurationSec[1] })}
                      </span>
                    </div>
                    <h2 className="text-lg font-semibold text-[#3D2E28] truncate">
                      {t(pattern.name)}
                    </h2>
                    <p className="text-xs text-[#6E5C54]">{t(pattern.cadence)}</p>
                  </div>
                </div>

                {/* Details */}
                <div className="p-6 space-y-4">
                  <div>
                    <h3 className="text-xs font-medium text-[#6E5C54] mb-1">{t('음향 특징')}</h3>
                    <p className="text-sm text-[#3D2E28] leading-relaxed">
                      {t(pattern.acousticTraits)}
                    </p>
                  </div>

                  <div>
                    <h3 className="text-xs font-medium text-[#6E5C54] mb-1">{t('고양이의 의도')}</h3>
                    <p className="text-sm text-[#3D2E28] leading-relaxed">
                      {t(pattern.meaning)}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#EADFD4]">
                    <h3 className="text-xs font-medium text-[#6E5C54] mb-1.5">
                      {t('권장 집사 대응')}
                    </h3>
                    <p className="text-sm text-[#3D2E28] leading-relaxed">
                      {t(pattern.defaultGuide[0])}
                    </p>
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 bg-[#FDF9F5] border-t border-[#EADFD4] flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handlePreview(pattern)}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-white border border-[#EADFD4] text-xs font-medium text-[#3D2E28] hover:bg-[#F7EFE7] flex items-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Volume2 className="w-4 h-4 text-[#D97757]" />
                    {isPlaying ? t('재생 중 (중지)') : t('소리 듣기')}
                  </button>

                  {pattern.sampleMp3Url && (
                    <button
                      type="button"
                      disabled={downloadingId === pattern.id}
                      onClick={() => void handleDownloadSingleMp3(pattern)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-[#EADFD4] text-xs font-medium text-[#6E5C54] hover:text-[#3D2E28] hover:bg-[#F7EFE7] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {downloadingId === pattern.id ? t('저장 중...') : t('MP3 저장')}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onTestPatternInStudio(pattern)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  {t('분석 테스트')}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
