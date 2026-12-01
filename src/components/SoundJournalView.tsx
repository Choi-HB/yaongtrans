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
} from 'lucide-react';
import type { EmotionKey, SoundLogItem } from '../types';
import { EMOTION_STYLES, getPatternById } from '../data/catVocalDatabase';
import { playSavedOrPatternAudio } from '../utils/audioAnalyzer';

interface SoundJournalViewProps {
  logs: SoundLogItem[];
  loading: boolean;
  isSignedIn: boolean;
  onRequestSignIn: () => void;
  onUpdateLog: (
    logId: string,
    updates: Partial<Pick<SoundLogItem, 'guardianNote' | 'contextTag' | 'guideCompleted'>>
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
  loading,
  isSignedIn,
  onRequestSignIn,
  onUpdateLog,
  onDeleteLog,
  onShareLogToCommunity,
  onGoToStudio,
}) => {
  const [emotionFilter, setEmotionFilter] = useState<'all' | EmotionKey>('all');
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
      setAudioError('소리를 재생할 수 없습니다. 브라우저 소리 설정을 확인해 주세요.');
    }
  }

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((log) => {
      if (emotionFilter !== 'all' && log.emotionKey !== emotionFilter) return false;
      if (!q) return true;
      return (
        log.catName.toLowerCase().includes(q) ||
        log.translation.toLowerCase().includes(q) ||
        log.guardianNote.toLowerCase().includes(q) ||
        log.matchedPatternName.toLowerCase().includes(q) ||
        log.contextTag.toLowerCase().includes(q)
      );
    });
  }, [logs, emotionFilter, searchQuery]);

  if (!isSignedIn) {
    return (
      <div className="bg-white border border-[#EADFD4] rounded-3xl p-10 text-center max-w-xl mx-auto my-8">
        <h2 className="text-xl font-semibold text-[#3D2E28] mb-2">
          우리 고양이 울음소리 일지
        </h2>
        <p className="text-sm text-[#6E5C54] mb-6 leading-relaxed">
          Google 계정으로 로그인하면 녹음한 감정 분석 결과와 집사 행동 가이드 실천 기록이 안전하게 저장됩니다.
        </p>
        <button
          type="button"
          onClick={onRequestSignIn}
          className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
        >
          <LogIn className="w-4 h-4" />
          Google로 로그인하고 일지 열기
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#EADFD4]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#3D2E28]">
            고양이 울음소리 일지
          </h1>
          <p className="text-sm text-[#6E5C54] mt-1.5">
            날짜별 울음소리 감정 기록과 집사 행동 가이드 완료 여부를 관리하세요.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-mono-tabular text-xs text-[#6E5C54] whitespace-nowrap">
            총 {logs.length}건 기록됨
          </span>
          <button
            type="button"
            onClick={onGoToStudio}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            새 소리 녹음하기
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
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
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-[#8B766C] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="이름, 번역, 메모 검색..."
            aria-label="일지 검색"
            className="w-full h-11 pl-10 pr-4 rounded-xl bg-white border border-[#EADFD4] text-sm text-[#3D2E28] focus:outline-none focus:ring-2 focus:ring-[#D97757]"
          />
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
            aria-label="닫기"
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
            {logs.length === 0 ? '아직 저장된 울음소리 기록이 없습니다' : '조건에 맞는 기록이 없습니다'}
          </h3>
          <p className="text-sm text-[#6E5C54] mb-5">
            {logs.length === 0
              ? '소리 분석 스튜디오에서 고양이의 첫 번째 울음소리를 녹음해 일지에 남겨보세요.'
              : '다른 감정 필터를 선택하거나 검색어를 지워보세요.'}
          </p>
          {logs.length === 0 && (
            <button
              type="button"
              onClick={onGoToStudio}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-sm font-medium transition-colors whitespace-nowrap"
            >
              첫 울음소리 기록하기
            </button>
          )}
        </div>
      )}

      {/* Journal Timeline List */}
      {!loading && filteredLogs.length > 0 && (
        <div className="space-y-4">
          {filteredLogs.map((log) => {
            const style = EMOTION_STYLES[log.emotionKey] || EMOTION_STYLES.affection;
            const dateStr = new Date(log.createdAtMs).toLocaleString('ko-KR', {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            });
            const isEditing = editingId === log.id;
            const isBusy = busyId === log.id;

            return (
              <article
                key={log.id}
                className="bg-white border border-[#EADFD4] rounded-3xl p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E5C54]">
                      <span className="font-medium text-[#3D2E28]">{log.catName}</span>
                      <span aria-hidden="true">·</span>
                      <span style={{ color: style.textHex }} className="font-medium">
                        {log.emotionLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{log.contextTag}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{log.dominantHz} Hz</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{dateStr}</span>
                    </div>

                    <h3 className="text-lg font-semibold text-[#3D2E28]">
                      “{log.translation}”
                    </h3>
                    <p className="text-xs text-[#6E5C54]">
                      DB 매칭: {log.matchedPatternName} (일치도{' '}
                      <span className="font-mono-tabular">{log.confidence}%</span>)
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                          재생 중...
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5 text-[#D97757]" />
                          {log.audioDataUrl ? '녹음 소리 듣기' : '기준음 듣기'}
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
                      {log.guideCompleted ? '가이드 실천 완료' : '가이드 완료 표시'}
                    </button>
                  </div>
                </div>

                {/* Action Guide Summary */}
                <div
                  className="rounded-2xl p-4 border text-sm space-y-1.5"
                  style={{
                    backgroundColor: style.pastelBg,
                    borderColor: style.pastelBorder,
                    color: style.textHex,
                  }}
                >
                  <p className="text-xs font-semibold">권장 집사 행동</p>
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
                          placeholder="집사 메모를 입력하세요..."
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
                          aria-label="메모 저장"
                          className="min-h-[40px] min-w-[40px] rounded-xl bg-[#D97757] text-white flex items-center justify-center"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          aria-label="메모 수정 취소"
                          className="min-h-[40px] min-w-[40px] rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-[#6E5C54] flex items-center justify-center"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <p className="text-sm text-[#6E5C54]">
                        {log.guardianNote ? (
                          <>
                            <span className="font-medium text-[#3D2E28]">집사 메모: </span>
                            {log.guardianNote}
                          </>
                        ) : (
                          '아직 작성된 메모가 없습니다.'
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
                      메모 수정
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
                      {log.isShared ? '공유 완료' : '커뮤니티 공유'}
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
                      aria-label="기록 삭제"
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
