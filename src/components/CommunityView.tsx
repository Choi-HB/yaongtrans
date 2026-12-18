import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Heart,
  MessageCircle,
  Volume2,
  Square,
  Share2,
  Send,
  Trash2,
  Check,
  LogIn,
  X,
  Flag,
} from 'lucide-react';
import type {
  CommunityPostItem,
  EmotionKey,
  PostCommentItem,
  SoundLogItem,
} from '../types';
import {
  COMMUNITY_CALICO_IMAGE,
  EMOTION_STYLES,
  getPatternById,
} from '../data/catVocalDatabase';
import { playSavedOrPatternAudio } from '../utils/audioAnalyzer';
import {
  collection,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { localeForLanguage, useI18n } from '../i18n';

interface CommunityViewProps {
  posts: CommunityPostItem[];
  likedPostIds: Set<string>;
  loading: boolean;
  isSignedIn: boolean;
  currentUid: string | null;
  recentLogs: SoundLogItem[];
  onRequestSignIn: () => void;
  onToggleLike: (post: CommunityPostItem) => Promise<void>;
  onAddComment: (postId: string, body: string) => Promise<void>;
  onDeletePost: (postId: string) => Promise<void>;
  onShareLogToCommunity: (log: SoundLogItem, customStory?: string) => Promise<void>;
}

const FILTER_TABS: { key: 'all' | EmotionKey; label: string }[] = [
  { key: 'all', label: '전체 소식' },
  { key: 'affection', label: '애정' },
  { key: 'hunger', label: '배고픔' },
  { key: 'play', label: '놀이' },
  { key: 'curiosity', label: '탐색' },
  { key: 'anxiety', label: '불안' },
];

export const CommunityView: React.FC<CommunityViewProps> = ({
  posts,
  likedPostIds,
  loading,
  isSignedIn,
  currentUid,
  recentLogs,
  onRequestSignIn,
  onToggleLike,
  onAddComment,
  onDeletePost,
  onShareLogToCommunity,
}) => {
  const { t, lang } = useI18n();
  const [filter, setFilter] = useState<'all' | EmotionKey>('all');
  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(null);
  const [comments, setComments] = useState<PostCommentItem[]>([]);
  const [commentInput, setCommentInput] = useState('');
  const [copiedPostId, setCopiedPostId] = useState<string | null>(null);
  const [playingPostId, setPlayingPostId] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [reportingPostId, setReportingPostId] = useState<string | null>(null);
  const [reportedIds, setReportedIds] = useState<Set<string>>(new Set());
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  // Quick share from recent journal entry
  const [selectedLogId, setSelectedLogId] = useState('');
  const [storyDraft, setStoryDraft] = useState('');
  const [sharingQuick, setSharingQuick] = useState(false);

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
    setPlayingPostId(null);
  }

  async function handlePlayPostAudio(post: CommunityPostItem) {
    setAudioError(null);
    if (playingPostId === post.id) {
      stopCurrentAudio();
      return;
    }
    stopCurrentAudio();
    const pattern = getPatternById(post.matchedPatternId);
    try {
      setPlayingPostId(post.id);
      const audio = await playSavedOrPatternAudio(post.audioDataUrl, pattern, () => {
        activeAudioRef.current = null;
        setPlayingPostId((curr) => (curr === post.id ? null : curr));
      });
      activeAudioRef.current = audio;
    } catch {
      setPlayingPostId(null);
      setAudioError(t('소리를 재생할 수 없습니다. 브라우저 소리 설정을 확인해 주세요.'));
    }
  }

  const shareableLogs = useMemo(
    () => recentLogs.filter((l) => !l.isShared).slice(0, 10),
    [recentLogs]
  );

  useEffect(() => {
    if (!isSignedIn || !openCommentsPostId) {
      setComments([]);
      return;
    }

    const commentsPath = `communityPosts/${openCommentsPostId}/comments`;
    const q = query(
      collection(db, commentsPath),
      where('postVisibility', '==', 'public'),
      orderBy('createdAt', 'asc')
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: PostCommentItem[] = snapshot.docs.map((d) => {
          const data = d.data();
          const createdAtMs =
            data.createdAt && typeof data.createdAt.toMillis === 'function'
              ? data.createdAt.toMillis()
              : Date.now();
          return {
            id: d.id,
            authorId: String(data.authorId || ''),
            authorName: String(data.authorName || t('집사')),
            body: String(data.body || ''),
            postVisibility: 'public',
            createdAtMs,
          };
        });
        setComments(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, commentsPath);
      }
    );

    return () => unsubscribe();
  }, [isSignedIn, openCommentsPostId]);

  const filteredPosts = useMemo(() => {
    if (filter === 'all') return posts;
    return posts.filter((p) => p.emotionKey === filter);
  }, [posts, filter]);

  async function handleCopyInviteLink(post: CommunityPostItem) {
    const shareText = t('[야옹번역실] {cat}의 울음소리 해석: "{translation}" ({emotion} · {hz}Hz)\n{origin}', {
      cat: post.catName,
      translation: post.translation,
      emotion: t(EMOTION_STYLES[post.emotionKey]?.label || post.emotionLabel),
      hz: post.dominantHz,
      origin: window.location.origin,
    });
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedPostId(post.id);
      window.setTimeout(() => setCopiedPostId(null), 2500);
    } catch {
      setCopiedPostId(null);
    }
  }

  async function handleQuickShareSubmit(e: React.FormEvent) {
    e.preventDefault();
    const targetLog = shareableLogs.find((l) => l.id === selectedLogId) || shareableLogs[0];
    if (!targetLog) return;

    setSharingQuick(true);
    try {
      await onShareLogToCommunity(targetLog, storyDraft.trim() || undefined);
      setStoryDraft('');
      setSelectedLogId('');
    } finally {
      setSharingQuick(false);
    }
  }

  if (!isSignedIn) {
    return (
      <div className="bg-white border border-[#EADFD4] rounded-3xl overflow-hidden max-w-3xl mx-auto my-6 grid grid-cols-1 md:grid-cols-12 items-stretch">
        <div className="md:col-span-5 bg-[#FCE8DB] min-h-[220px]">
          <img
            src={COMMUNITY_CALICO_IMAGE}
            alt={t('따뜻한 리넨 위에 누워 있는 삼색 고양이')}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
          <div className="md:col-span-7 p-8 flex flex-col justify-center space-y-4">
            <h1 className="text-xl font-semibold text-[#3D2E28]">
              {t('집사 커뮤니티에서 고양이 이야기를 나누세요')}
            </h1>
            <p className="text-sm text-[#6E5C54] leading-relaxed">
              {t('다른 집사들이 기록한 고양이의 실제 울음소리와 상황 에피소드를 듣고, 공감과 케어 경험을 나눌 수 있는 공간입니다.')}
            </p>
            <ul className="text-xs text-[#6E5C54] space-y-1.5 bg-[#FDF9F5] border border-[#EADFD4] rounded-2xl p-4">
              <li>• {t('음향 분석 스튜디오나 감정 일지에서 기록한 소리를 선택적으로 공유할 수 있습니다.')}</li>
              <li>• {t('모든 게시물은 반려묘와 보호자를 존중하는 운영 원칙에 따라 관리됩니다.')}</li>
            </ul>
            <div>
              <button
                type="button"
                onClick={onRequestSignIn}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <LogIn className="w-4 h-4" />
                {t('Google로 로그인하고 피드 보기')}
              </button>
            </div>
          </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#EADFD4]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#3D2E28]">
            {t('집사 소리 공유 커뮤니티')}
          </h1>
          <p className="text-sm text-[#6E5C54] mt-1.5">
            {t('고양이들의 다양한 울음소리 해석과 에피소드를 공유하고 공감을 나누는 공간입니다.')}
          </p>
        </div>
        <span className="font-mono-tabular text-xs text-[#6E5C54] whitespace-nowrap">
          {t('공유된 소리 {count}건', { count: posts.length })}
        </span>
      </div>

      <div className="p-4 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] text-xs text-[#6E5C54]">
        <strong className="text-[#3D2E28] font-medium">{t('커뮤니티 이용 안내: ')}</strong>
        {t('서로 존중하는 표현을 사용해 주세요. 스팸·상업 광고, 비방, 동물 학대 등 정책 위반 게시물은 신고 버튼을 통해 접수할 수 있으며 사전 통보 없이 제한될 수 있습니다.')}
      </div>

      {/* Share from Diary Card */}
      {shareableLogs.length > 0 && (
        <form
          onSubmit={(e) => void handleQuickShareSubmit(e)}
          className="bg-white border border-[#EADFD4] rounded-3xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-[#3D2E28]">
              {t('내 일지 기록 커뮤니티에 공유하기')}
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5">
              <select
                value={selectedLogId || shareableLogs[0]?.id || ''}
                onChange={(e) => setSelectedLogId(e.target.value)}
                aria-label={t('공유할 일지 선택')}
                className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm text-[#3D2E28]"
              >
                {shareableLogs.map((log) => (
                  <option key={log.id} value={log.id}>
                    [{log.catName}] {t(EMOTION_STYLES[log.emotionKey]?.label || log.emotionLabel)} · {log.translation.slice(0, 24)}...
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-5">
              <input
                type="text"
                maxLength={400}
                value={storyDraft}
                onChange={(e) => setStoryDraft(e.target.value)}
                placeholder={t('친구들에게 들려줄 짧은 에피소드를 적어보세요')}
                className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm text-[#3D2E28]"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={sharingQuick}
                className="w-full h-11 px-4 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-sm font-medium transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {sharingQuick ? t('게시 중...') : t('올리기')}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-[#F7EFE7] rounded-2xl w-fit border border-[#EADFD4]">
        {FILTER_TABS.map((opt) => {
          const active = filter === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => setFilter(opt.key)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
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

      {/* Loading */}
      {loading && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-56 rounded-3xl bg-white border border-[#EADFD4] animate-pulse"
            />
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && filteredPosts.length === 0 && (
        <div className="bg-white border border-[#EADFD4] rounded-3xl p-10 text-center">
          <h3 className="text-base font-semibold text-[#3D2E28] mb-1">
            {t('아직 공유된 고양이 소리가 없습니다')}
          </h3>
          <p className="text-sm text-[#6E5C54]">
            {t('소리 분석 스튜디오나 감정 일지에서 첫 번째 고양이 목소리를 커뮤니티에 공유해 보세요!')}
          </p>
        </div>
      )}

      {/* Community Feed Cards */}
      {!loading && filteredPosts.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredPosts.map((post) => {
            const style = EMOTION_STYLES[post.emotionKey] || EMOTION_STYLES.affection;
            const liked = likedPostIds.has(post.id);
            const isAuthor = currentUid === post.authorId;
            const isCommentsOpen = openCommentsPostId === post.id;
            const dateStr = new Date(post.createdAtMs).toLocaleDateString(localeForLanguage(lang), {
              month: 'short',
              day: 'numeric',
            });

            return (
              <article
                key={post.id}
                className="bg-white border border-[#EADFD4] rounded-3xl p-6 flex flex-col justify-between space-y-5"
              >
                <div className="space-y-4">
                  {/* Metadata Header (Zero-Pill) */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-xs text-[#6E5C54] flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-[#3D2E28]">{post.authorName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{post.catName}</span>
                      <span aria-hidden="true">·</span>
                      <span style={{ color: style.textHex }} className="font-medium">
                        {t(EMOTION_STYLES[post.emotionKey]?.label || post.emotionLabel)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{post.dominantHz} Hz</span>
                      <span aria-hidden="true">·</span>
                      <span>{dateStr}</span>
                    </div>

                    {isAuthor ? (
                      <button
                        type="button"
                        onClick={() => void onDeletePost(post.id)}
                        aria-label={t('공유 글 삭제')}
                        className="text-[#8B766C] hover:text-[#C25454] p-1"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setReportingPostId((curr) => (curr === post.id ? null : post.id))
                        }
                        aria-label={t('게시물 신고')}
                        className="text-xs text-[#8B766C] hover:text-[#C25454] px-2 py-1 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        {reportedIds.has(post.id) ? t('신고됨') : t('신고')}
                      </button>
                    )}
                  </div>

                  {reportingPostId === post.id && !reportedIds.has(post.id) && (
                    <div className="p-3 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-2 text-xs">
                      <p className="font-medium text-[#3D2E28]">{t('이 게시물을 신고하는 이유를 선택해 주세요:')}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {['스팸 · 광고', '부적절한 언어', '유해 · 학대 의심', '허위 정보'].map(
                          (reason) => (
                            <button
                              key={reason}
                              type="button"
                              onClick={() => {
                                setReportedIds((prev) => new Set(prev).add(post.id));
                                setReportingPostId(null);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#EADFD4] text-[#3D2E28] hover:bg-[#F9E2E2]/60"
                            >
                              {t(reason)}
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}

                  {/* Translated Cat Speech */}
                  <div
                    className="rounded-2xl p-5 border"
                    style={{
                      backgroundColor: style.pastelBg,
                      borderColor: style.pastelBorder,
                    }}
                  >
                    <p className="text-xs mb-1.5" style={{ color: style.textHex }}>
                      {t(getPatternById(post.matchedPatternId).name)}
                    </p>
                    <p className="text-lg font-semibold text-[#3D2E28] leading-snug">
                      “{post.translation}”
                    </p>
                  </div>

                  {post.story && (
                    <p className="text-sm text-[#3D2E28] leading-relaxed">{post.story}</p>
                  )}
                </div>

                <div className="space-y-4">
                  {/* Action Row */}
                  <div className="pt-4 border-t border-[#EADFD4] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void onToggleLike(post)}
                        className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          liked
                            ? 'bg-[#FCE8DB] border-[#F2C9B2] text-[#6E3524]'
                            : 'bg-[#FDF9F5] border-[#EADFD4] text-[#6E5C54] hover:text-[#3D2E28]'
                        }`}
                      >
                        <Heart className={`w-3.5 h-3.5 ${liked ? 'fill-current' : ''}`} />
                        {t('공감해요')} <span className="font-mono-tabular">{post.likesCount}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setOpenCommentsPostId(isCommentsOpen ? null : post.id)
                        }
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-xs font-medium text-[#6E5C54] hover:text-[#3D2E28] flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        {t('댓글')} <span className="font-mono-tabular">{post.commentsCount}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handlePlayPostAudio(post)}
                        className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          playingPostId === post.id
                            ? 'bg-[#FCE8DB] border-[#F2C9B2] text-[#6E3524]'
                            : 'bg-[#FDF9F5] border-[#EADFD4] text-[#3D2E28] hover:bg-[#F7EFE7]'
                        }`}
                      >
                        {playingPostId === post.id ? (
                          <>
                            <Square className="w-3.5 h-3.5 text-[#D97757] fill-current" />
                            {t('재생 중...')}
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3.5 h-3.5 text-[#D97757]" />
                            {post.audioDataUrl ? t('녹음 소리 듣기') : t('기준음 듣기')}
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopyInviteLink(post)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-xs font-medium text-[#3D2E28] hover:bg-[#F7EFE7] flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        {copiedPostId === post.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#4E8B63]" />
                            {t('복사됨')}
                          </>
                        ) : (
                          <>
                            <Share2 className="w-3.5 h-3.5" />
                            {t('친구 공유')}
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Comments Drawer */}
                  {isCommentsOpen && (
                    <div className="pt-4 border-t border-[#EADFD4] space-y-3">
                      {comments.length === 0 ? (
                        <p className="text-xs text-[#8B766C]">
                          {t('아직 댓글이 없습니다. 첫 따뜻한 인사를 남겨보세요.')}
                        </p>
                      ) : (
                        <ul className="space-y-2 max-h-48 overflow-y-auto pr-1">
                          {comments.map((c) => (
                            <li
                              key={c.id}
                              className="p-3 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-xs"
                            >
                              <span className="font-semibold text-[#3D2E28] mr-2">
                                {c.authorName}
                              </span>
                              <span className="text-[#3D2E28]">{c.body}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!commentInput.trim()) return;
                          await onAddComment(post.id, commentInput.trim());
                          setCommentInput('');
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          maxLength={300}
                          value={commentInput}
                          onChange={(e) => setCommentInput(e.target.value)}
                          placeholder={t('따뜻한 댓글을 입력하세요...')}
                          className="flex-1 h-10 px-3 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-xs text-[#3D2E28]"
                        />
                        <button
                          type="submit"
                          aria-label={t('댓글 등록')}
                          className="min-h-[40px] px-3.5 rounded-xl bg-[#D97757] text-white text-xs font-medium flex items-center gap-1 whitespace-nowrap"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {t('등록')}
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
