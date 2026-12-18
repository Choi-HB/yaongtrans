import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Volume2,
  Square,
  CheckCircle2,
  Circle,
  Trash2,
  Share2,
  Edit3,
  Check,
  X,
  LogIn,
  Star,
} from 'lucide-react';
import type { CatProfile, EmotionKey, SoundLogItem } from '../types';
import { EMOTION_STYLES, getPatternById } from '../data/catVocalDatabase';
import { playSavedOrPatternAudio } from '../utils/audioAnalyzer';
import { localeForLanguage, useI18n } from '../i18n';

interface SoundJournalViewProps {
  logs: SoundLogItem[];
  cats: CatProfile[];
  loading: boolean;
  isSignedIn: boolean;
  onRequestSignIn: () => void;
  onUpdateLog: (
    logId: string,
    updates: Partial<Pick<SoundLogItem, 'guardianNote' | 'contextTag' | 'guideCompleted' | 'isFavorite'>>
  ) => Promise<void>;
  onDeleteLog: (logId: string) => Promise<void>;
  onShareLogToCommunity: (log: SoundLogItem) => Promise<void>;
  onGoToStudio: () => void;
}

const EMOTION_FILTERS: { key: 'all' | EmotionKey; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'affection', label: '애정' },
  { key: 'hunger', label: '배고픔' },
  { key: 'play', label: '놀이' },
  { key: 'curiosity', label: '탐색' },
  { key: 'demand', label: '요구' },
  { key: 'anxiety', label: '불안' },
  { key: 'distress', label: '불편' },
];

export const SoundJournalView: React.FC<SoundJournalViewProps> = ({
  logs,
  cats,
  loading,
  isSignedIn,
  onRequestSignIn,
  onUpdateLog,
  onDeleteLog,
  onShareLogToCommunity,
  onGoToStudio,
}) => {
  const { t, lang } = useI18n();
  const [emotionFilter, setEmotionFilter] = useState<'all' | EmotionKey>('all');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
        activeAudioRef.current = null;
      }
    };
  }, []);

  function stopCurrentAudio() {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current.currentTime = 0;
      activeAudioRef.current = null;
    }
    setPlayingId(null);
  }

  async function handlePlayLogAudio(log: SoundLogItem) {
    setAudioError(null);
    if (playingId === log.id) {
      stopCurrentAudio();
      return;
    }
    stopCurrentAudio();
    const pattern = getPatternById(log.matchedPatternId);
    try {
      setPlayingId(log.id);
      const audio = await playSavedOrPatternAudio(log.audioDataUrl, pattern, () => {
        activeAudioRef.current = null;
        setPlayingId((curr) => (curr === log.id ? null : curr));
      });
      activeAudioRef.current = audio;
    } catch {
      setPlayingId(null);
      setAudioError(t('소리를 재생할 수 없습니다. 브라우저 소리 설정을 확인해 주세요.'));
    }
  }

  const catOptions = useMemo(() => {
    const names = new Set<string>(cats.map((c) => c.name));
    for (const log of logs) {
      if (log.catName) names.add(log.catName);
    }
    return Array.from(names);
  }, [cats, logs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((log) => {
      if (emotionFilter !== 'all' && log.emotionKey !== emotionFilter) return false;
      if (catFilter !== 'all' && log.catName !== catFilter) return false;
      if (favoritesOnly && !log.isFavorite) return false;
      if (!q) return true;
      return (
        log.catName.toLowerCase().includes(q) ||
        log.translation.toLowerCase().includes(q) ||
        (log.situationInterpretation || '').toLowerCase().includes(q) ||
        log.guardianNote.toLowerCase().includes(q) ||
        log.matchedPatternName.toLowerCase().includes(q) ||
        log.contextTag.toLowerCase().includes(q)
      );
    });
  }, [logs, emotionFilter, catFilter, favoritesOnly, searchQuery]);

  // Precompute previous recording for each log (matching same cat earlier in time)
  const previousByLogId = useMemo(() => {
    const map = new Map<string, SoundLogItem>();
    for (let i = 0; i < logs.length; i++) {
      const current = logs[i];
      for (let j = i + 1; j < logs.length; j++) {
        const candidate = logs[j];
        const sameCat =
          current.catId && candidate.catId
            ? current.catId === candidate.catId
            : current.catName === candidate.catName;
        if (sameCat) {
          map.set(current.id, candidate);
          break;
        }
      }
    }
    return map;
  }, [logs]);

  if (!isSignedIn) {
    return (
      <div className="bg-white border border-[#EADFD4] rounded-3xl p-10 text-center max-w-xl mx-auto my-8">
        <h1 className="text-xl font-semibold text-[#3D2E28] mb-2">
          {t('우리 고양이 울음소리 일지')}
        </h1>
        <p className="text-sm text-[#6E5C54] mb-6 leading-relaxed">
          {t('Google 계정으로 로그인하면 고양이별 녹음 음성과 감정 분석 기록, 즐겨찾기, 이전 기록과의 비교가 안전하게 저장됩니다.')}
        </p>
        <button
          type="button"
          onClick={onRequestSignIn}
          className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
        >
          <LogIn className="w-4 h-4" />
          {t('Google로 로그인하고 일지 열기')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#EADFD4]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#3D2E28]">
            {t('고양이 울음소리 일지')}
          </h1>
          <p className="text-sm text-[#6E5C54] mt-1.5">
            {t('날짜별 울음 기록과 실제 녹음 재생, 즐겨찾기, 이전 기록과의 비교를 한곳에서 관리하세요.')}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-mono-tabular text-xs text-[#6E5C54] whitespace-nowrap">
            {t('총 {count}건 기록됨', { count: logs.length })}
          </span>
          <button
            type="button"
            onClick={onGoToStudio}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            {t('새 소리 녹음하기')}
          </button>
        </div>
      </div>

      {/* Filters & Search Bar */}
      <div className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap gap-1.5 p-1.5 bg-[#F7EFE7] rounded-2xl border border-[#EADFD4]">
            {EMOTION_FILTERS.map((opt) => {
              const active = emotionFilter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setEmotionFilter(opt.key)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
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

          <div className="flex flex-wrap items-center gap-2.5">
            {catOptions.length > 1 && (
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                aria-label={t('고양이별 필터')}
                className="h-11 px-3 rounded-xl bg-white border border-[#EADFD4] text-xs font-medium text-[#3D2E28]"
              >
                <option value="all">{t('모든 고양이')}</option>
                {catOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setFavoritesOnly((prev) => !prev)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                favoritesOnly
                  ? 'bg-[#FDF2D0] border-[#EEDB9E] text-[#664611]'
                  : 'bg-white border-[#EADFD4] text-[#6E5C54] hover:text-[#3D2E28]'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-current text-[#C58B2A]' : ''}`} />
              {t('즐겨찾기만')}
            </button>

            <div className="relative w-full sm:w-60">
              <Search className="w-4 h-4 text-[#8B766C] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('이름, 해석, 메모 검색...')}
                aria-label={t('일지 검색')}
                className="w-full h-11 pl-10 pr-4 rounded-xl bg-white border border-[#EADFD4] text-sm text-[#3D2E28] focus:outline-none focus:ring-2 focus:ring-[#D97757]"
              />
            </div>
          </div>
        </div>
      </div>

      {audioError && (
        <div
          role="alert"
          className="p-3.5 rounded-2xl bg-[#F9E2E2] border border-[#EAC0C0] text-[#632222] text-xs flex items-center justify-between gap-2"
        >
          <span>{audioError}</span>
          <button
            type="button"
            onClick={() => setAudioError(null)}
            className="text-[#632222] hover:opacity-75"
            aria-label={t('닫기')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Loading State */}
      {loading && (
        <div className="space-y-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-36 rounded-3xl bg-white border border-[#EADFD4] p-6 animate-pulse"
            />
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && filteredLogs.length === 0 && (
        <div className="bg-white border border-[#EADFD4] rounded-3xl p-10 text-center">
          <h3 className="text-base font-semibold text-[#3D2E28] mb-1.5">
            {logs.length === 0 ? t('아직 저장된 울음소리 기록이 없습니다') : t('조건에 맞는 기록이 없습니다')}
          </h3>
          <p className="text-sm text-[#6E5C54] mb-5">
            {logs.length === 0
              ? t('소리 분석 스튜디오에서 고양이의 첫 번째 울음소리를 녹음해 일지에 남겨보세요.')
              : t('다른 감정 필터나 고양이 필터를 선택하거나 검색어를 지워보세요.')}
          </p>
          {logs.length === 0 && (
            <button
              type="button"
              onClick={onGoToStudio}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-sm font-medium transition-colors whitespace-nowrap"
            >
              {t('첫 울음소리 기록하기')}
            </button>
          )}
        </div>
      )}

      {/* Journal Timeline List */}
      {!loading && filteredLogs.length > 0 && (
        <div className="space-y-4">
          {filteredLogs.map((log) => {
            const style = EMOTION_STYLES[log.emotionKey] || EMOTION_STYLES.affection;
            const dateStr = new Date(log.createdAtMs).toLocaleString(localeForLanguage(lang), {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            });
            const isEditing = editingId === log.id;
            const isBusy = busyId === log.id;
            const prevLog = previousByLogId.get(log.id);
            const hzDiff = prevLog ? log.dominantHz - prevLog.dominantHz : 0;
            const durDiff = prevLog ? Number((log.durationSec - prevLog.durationSec).toFixed(1)) : 0;

            return (
              <article
                key={log.id}
                className="bg-white border border-[#EADFD4] rounded-3xl p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E5C54]">
                      <span className="font-semibold text-[#3D2E28]">{log.catName}</span>
                      <span aria-hidden="true">·</span>
                      <span style={{ color: style.textHex }} className="font-medium">
                        {t(EMOTION_STYLES[log.emotionKey]?.label || log.emotionLabel)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{t(log.contextTag)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{log.dominantHz} Hz</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{t('{value}초', { value: log.durationSec })}</span>
                      {log.repetitionCount && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{t('반복 {count}회', { count: log.repetitionCount })}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{dateStr}</span>
                    </div>

                    <h3 className="text-lg font-semibold text-[#3D2E28]">
                      {log.translation}
                    </h3>
                    {log.situationInterpretation && (
                      <p className="text-sm text-[#5C4B44] leading-relaxed">
                        {log.situationInterpretation}
                      </p>
                    )}
                    <p className="text-xs text-[#6E5C54]">
                      {t('기준 패턴: {pattern} (일치도 ', { pattern: t(getPatternById(log.matchedPatternId).name) })}
                      <span className="font-mono-tabular">{log.confidence}%</span>)
                      {log.pitchContour ? t(' · 음높이 {value}', { value: t(log.pitchContour) }) : ''}
                      {log.volumeTrend ? t(' · 음량 {value}', { value: t(log.volumeTrend) }) : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      aria-label={log.isFavorite ? t('즐겨찾기 해제') : t('즐겨찾기 추가')}
                      onClick={async () => {
                        setBusyId(log.id);
                        try {
                          await onUpdateLog(log.id, { isFavorite: !log.isFavorite });
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className={`min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded-xl border flex items-center justify-center transition-colors ${
                        log.isFavorite
                          ? 'bg-[#FDF2D0] border-[#EEDB9E] text-[#C58B2A]'
                          : 'bg-[#FDF9F5] border-[#EADFD4] text-[#8B766C] hover:text-[#3D2E28]'
                      }`}
                    >
                      <Star className={`w-4 h-4 ${log.isFavorite ? 'fill-current' : ''}`} />
                    </button>

                    <button
                      type="button"
                      onClick={() => void handlePlayLogAudio(log)}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        playingId === log.id
                          ? 'bg-[#FCE8DB] border-[#F2C9B2] text-[#6E3524]'
                          : 'bg-[#FDF9F5] border-[#EADFD4] text-[#3D2E28] hover:bg-[#F7EFE7]'
                      }`}
                    >
                      {playingId === log.id ? (
                        <>
                          <Square className="w-3.5 h-3.5 text-[#D97757] fill-current" />
                          {t('재생 중...')}
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5 text-[#D97757]" />
                          {log.audioDataUrl ? t('녹음 소리 듣기') : t('기준음 듣기')}
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setBusyId(log.id);
                        try {
                          await onUpdateLog(log.id, { guideCompleted: !log.guideCompleted });
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        log.guideCompleted
                          ? 'bg-[#E3EFE6] border-[#BFD9C6] text-[#254C33]'
                          : 'bg-[#FDF9F5] border-[#EADFD4] text-[#6E5C54] hover:text-[#3D2E28]'
                      }`}
                    >
                      {log.guideCompleted ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <Circle className="w-3.5 h-3.5" />
                      )}
                      {log.guideCompleted ? t('가이드 실천 완료') : t('가이드 완료 표시')}
                    </button>
                  </div>
                </div>

                {/* Comparison with Previous Recording for the Same Cat */}
                {prevLog && (
                  <div className="px-4 py-2.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-xs text-[#6E5C54]">
                    <span className="font-medium text-[#3D2E28]">{t('이전 분석과 비교: ')}</span>
                    {t('직전 {cat} 기록({emotion}, {hz} Hz, {dur}초) 대비 주 주파수 ', {
                      cat: prevLog.catName,
                      emotion: t(EMOTION_STYLES[prevLog.emotionKey]?.label || prevLog.emotionLabel),
                      hz: prevLog.dominantHz,
                      dur: prevLog.durationSec,
                    })}
                    <span className="font-mono-tabular font-medium text-[#3D2E28]">
                      {hzDiff >= 0 ? `+${hzDiff}` : hzDiff} Hz
                    </span>
                    {t(', 발성 길이 ')}
                    <span className="font-mono-tabular font-medium text-[#3D2E28]">
                      {durDiff >= 0 ? `+${durDiff}` : durDiff}
                    </span>
                    {t('초')}
                  </div>
                )}

                {/* Action Guide Summary */}
                <div
                  className="rounded-2xl p-4 border text-sm space-y-1.5"
                  style={{
                    backgroundColor: style.pastelBg,
                    borderColor: style.pastelBorder,
                    color: style.textHex,
                  }}
                >
                  <p className="text-xs font-semibold">{t('보호자 조언')}</p>
                  <ul className="space-y-1 text-[#3D2E28]">
                    {log.actionGuide.map((step, i) => (
                      <li key={i} className="flex items-start gap-2 text-xs sm:text-sm">
                        <span className="font-mono-tabular font-medium text-[#6E5C54]">
                          0{i + 1}.
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Guardian Note & Bottom Actions */}
                <div className="pt-3 border-t border-[#EADFD4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex-1">
                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={500}
                          value={draftNote}
                          onChange={(e) => setDraftNote(e.target.value)}
                          placeholder={t('집사 메모를 입력하세요...')}
                          className="flex-1 h-10 px-3 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm text-[#3D2E28]"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyId(log.id);
                            try {
                              await onUpdateLog(log.id, { guardianNote: draftNote.trim() });
                              setEditingId(null);
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          aria-label={t('메모 저장')}
                          className="min-h-[40px] min-w-[40px] rounded-xl bg-[#D97757] text-white flex items-center justify-center"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          aria-label={t('메모 수정 취소')}
                          className="min-h-[40px] min-w-[40px] rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-[#6E5C54] flex items-center justify-center"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <p className="text-sm text-[#6E5C54]">
                        {log.guardianNote ? (
                          <>
                            <span className="font-medium text-[#3D2E28]">{t('보호자 메모: ')}</span>
                            {log.guardianNote}
                          </>
                        ) : (
                          t('아직 작성된 메모가 없습니다.')
                        )}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(log.id);
                        setDraftNote(log.guardianNote || '');
                      }}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium text-[#6E5C54] hover:text-[#3D2E28] hover:bg-[#FDF9F5] flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      {t('메모 수정')}
                    </button>

                    <button
                      type="button"
                      disabled={log.isShared || isBusy}
                      onClick={async () => {
                        setBusyId(log.id);
                        try {
                          await onShareLogToCommunity(log);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium text-[#3D2E28] bg-[#FDF9F5] border border-[#EADFD4] hover:bg-[#FCE8DB] flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      {log.isShared ? t('공유 완료') : t('커뮤니티 공유')}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setBusyId(log.id);
                        try {
                          await onDeleteLog(log.id);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      aria-label={t('기록 삭제')}
                      className="min-h-[40px] min-w-[40px] rounded-xl text-[#8B766C] hover:text-[#C25454] hover:bg-[#F9E2E2]/50 flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
