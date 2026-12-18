import React, { useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Mic,
  Database,
  BookOpen,
  BarChart3,
  Users,
  LogIn,
  LogOut,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import type {
  AlertSettings,
  AnalysisResult,
  AppTab,
  CatProfile,
  CommunityPostItem,
  EmotionSignalItem,
  EmotionSignalLevel,
  SoundLogItem,
  UserProfile,
  VocalPattern,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SoundAnalyzerView } from './components/SoundAnalyzerView';
import { VocalDatabaseView } from './components/VocalDatabaseView';
import { SoundJournalView } from './components/SoundJournalView';
import { AlertsAndFrequencyView } from './components/AlertsAndFrequencyView';
import { CommunityView } from './components/CommunityView';
import { CatProfileModal } from './components/CatProfileModal';
import { LegalInfoView } from './components/LegalInfoView';
import { PromoVideoStudioView } from './components/PromoVideoStudioView';
import { CatCareGuideView } from './components/CatCareGuideView';
import { I18nProvider, LANGUAGES, useI18n, type Language } from './i18n';

const DEFAULT_ALERT_SETTINGS: Omit<AlertSettings, 'userId' | 'updatedAt'> = {
  dailyThreshold: 8,
  anxietyBurstThreshold: 3,
  nightAlertEnabled: true,
  nightStartHour: 23,
  nightEndHour: 6,
  browserNotifyEnabled: false,
};

function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.slice(0, 120);
}

const AUDIO_DATA_URL_REGEX = /^data:audio\/[a-zA-Z0-9.+\-]+;base64,[A-Za-z0-9+/=]+$/;
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_SIGNAL_LEVELS = new Set<EmotionSignalLevel>([
  '높음',
  '보통',
  '추가 확인 필요',
  '뚜렷한 근거 없음',
]);

function sanitizeAudioDataUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  if (value.length === 0 || value.length > 280000) return undefined;
  return AUDIO_DATA_URL_REGEX.test(value) ? value : undefined;
}

function sanitizeFirestoreId(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return SAFE_ID_REGEX.test(value) ? value : undefined;
}

function sanitizeEmotionSignals(value: unknown): EmotionSignalItem[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items: EmotionSignalItem[] = [];
  for (const raw of value.slice(0, 3)) {
    if (!raw || typeof raw !== 'object') continue;
    const label = String((raw as { label?: unknown }).label || '').trim().slice(0, 40);
    const level = (raw as { level?: unknown }).level;
    if (!label || typeof level !== 'string' || !VALID_SIGNAL_LEVELS.has(level as EmotionSignalLevel)) {
      continue;
    }
    items.push({ label, level: level as EmotionSignalLevel });
  }
  return items.length > 0 ? items : undefined;
}

function sanitizeGuardianChecks(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value
    .map((v) => String(v || '').trim().slice(0, 160))
    .filter(Boolean)
    .slice(0, 4);
  return items.length > 0 ? items : undefined;
}

const NAV_ITEMS: { key: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'studio', label: '소리 분석', icon: Mic },
  { key: 'database', label: '울음 DB', icon: Database },
  { key: 'journal', label: '감정 일지', icon: BookOpen },
  { key: 'alerts', label: '빈도·알림', icon: BarChart3 },
  { key: 'community', label: '커뮤니티', icon: Users },
  { key: 'guide', label: '가이드', icon: BookOpen },
];

const HASH_TABS: AppTab[] = ['guide', 'about', 'privacy', 'terms', 'promo'];

const FAMILY_SITES: { name: string; url: string }[] = [
  { name: '해외배경 사진찍기', url: 'https://product-bakone.pages.dev/' },
  { name: '무료 로또 자동 생성기', url: 'https://lottograe.pages.dev/' },
  { name: '당구연습, AI와 맞대결', url: 'https://billiards-efv.pages.dev/' },
  { name: '서울전통시장 구경하기', url: 'https://seoulmarket-es1.pages.dev/' },
  { name: 'AI진단 퍼스널컬러', url: 'https://personalcolor-ao0.pages.dev/' },
];

function getInitialTab(): AppTab {
  if (typeof window === 'undefined') return 'studio';
  const hash = window.location.hash.replace('#', '');
  if (hash === 'about' || hash === 'privacy' || hash === 'terms' || hash === 'promo' || hash === 'guide') {
    return hash;
  }
  return 'studio';
}

function MainApp() {
  const { t, lang, setLang } = useI18n();
  const [activeTab, setActiveTab] = useState<AppTab>(getInitialTab);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [cats, setCats] = useState<CatProfile[]>([]);
  const [selectedCatId, setSelectedCatId] = useState<string | null>(null);
  const [showCatModal, setShowCatModal] = useState(false);

  const [logs, setLogs] = useState<SoundLogItem[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const [alertSettings, setAlertSettings] = useState<AlertSettings>({
    userId: '',
    ...DEFAULT_ALERT_SETTINGS,
  });

  const [communityPosts, setCommunityPosts] = useState<CommunityPostItem[]>([]);
  const [communityLoading, setCommunityLoading] = useState(false);
  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(new Set());

  const [pendingSamplePattern, setPendingSamplePattern] = useState<VocalPattern | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileCatName, setProfileCatName] = useState('모찌');
  const [profileCatBreed, setProfileCatBreed] = useState('');
  const [profileDisplayName, setProfileDisplayName] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<{
    title: string;
    message: string;
    showNewTabLink: boolean;
  } | null>(null);

  function navigateTab(nextTab: AppTab) {
    setActiveTab(nextTab);
    if (typeof window !== 'undefined') {
      if (HASH_TABS.includes(nextTab)) {
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${window.location.search}#${nextTab}`
        );
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    }
  }

  function showToast(msg: string) {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 3500);
  }

  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash.replace('#', '');
      if (hash === 'about' || hash === 'privacy' || hash === 'terms' || hash === 'promo' || hash === 'guide') {
        setActiveTab(hash);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // 1. Auth Listener & Profile Bootstrap
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setProfile(null);
        setCats([]);
        setSelectedCatId(null);
        setShowCatModal(false);
        setLogs([]);
        setCommunityPosts([]);
        setLikedPostIds(new Set());
        setAlertSettings({ userId: '', ...DEFAULT_ALERT_SETTINGS });
        return;
      }

      const userRef = doc(db, 'users', nextUser.uid);
      try {
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile(data);
          setProfileCatName(data.catName || '모찌');
          setProfileCatBreed(data.catBreed || '');
          setProfileDisplayName(data.displayName || nextUser.displayName || t('집사'));
        } else {
          const fallbackName = (nextUser.displayName || t('다정한 집사')).slice(0, 60);
          const initialProfile: UserProfile = {
            uid: nextUser.uid,
            displayName: fallbackName,
            email: (nextUser.email || 'user@example.com').slice(0, 160),
            catName: '모찌',
            catBreed: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, initialProfile);
          setProfile(initialProfile);
          setProfileCatName('모찌');
          setProfileCatBreed('');
          setProfileDisplayName(fallbackName);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${nextUser.uid}`);
      }
    });

    return () => unsubscribe();
  }, []);

  // 2. Real-time Firestore Subscriptions (only when authReady && user !== null)
  useEffect(() => {
    if (!authReady || !user) return;

    const catsPath = `users/${user.uid}/cats`;
    const catsQuery = query(
      collection(db, catsPath),
      where('userId', '==', user.uid)
    );

    const unsubCats = onSnapshot(
      catsQuery,
      (snapshot) => {
        const nextCats: CatProfile[] = snapshot.docs
          .map((d) => {
            const data = d.data();
            const createdAtMs =
              data.createdAt && typeof data.createdAt.toMillis === 'function'
                ? data.createdAt.toMillis()
                : Date.now();
            return {
              id: d.id,
              userId: String(data.userId || user.uid),
              name: String(data.name || '고양이'),
              ageYears: Number(data.ageYears ?? 2),
              gender:
                data.gender === 'male' || data.gender === 'female'
                  ? (data.gender as 'male' | 'female')
                  : ('unknown' as const),
              personality: String(data.personality || ''),
              vocalHabit: String(data.vocalHabit || ''),
              healthNotes: String(data.healthNotes || ''),
              createdAtMs,
            };
          })
          .sort((a, b) => a.createdAtMs - b.createdAtMs);

        setCats(nextCats);
        setSelectedCatId((curr) => {
          if (curr && nextCats.some((c) => c.id === curr)) return curr;
          return nextCats[0]?.id || null;
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, catsPath);
      }
    );

    setLogsLoading(true);
    const logsPath = `users/${user.uid}/soundLogs`;
    const logsQuery = query(
      collection(db, logsPath),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(100)
    );

    const unsubLogs = onSnapshot(
      logsQuery,
      (snapshot) => {
        const nextLogs: SoundLogItem[] = snapshot.docs.map((d) => {
          const data = d.data();
          const createdAtMs =
            data.createdAt && typeof data.createdAt.toMillis === 'function'
              ? data.createdAt.toMillis()
              : Date.now();
          return {
            id: d.id,
            userId: String(data.userId || user.uid),
            catId: sanitizeFirestoreId(data.catId),
            catName: String(data.catName || '모찌'),
            emotionKey: data.emotionKey || 'affection',
            emotionLabel: String(data.emotionLabel || '애정 · 기쁨'),
            matchedPatternId: String(data.matchedPatternId || 'greeting_chirrup'),
            matchedPatternName: String(data.matchedPatternName || '반가운 애교 트릴'),
            confidence: Number(data.confidence || 80),
            dominantHz: Number(data.dominantHz || 480),
            durationSec: Number(data.durationSec || 1.0),
            translation: String(data.translation || ''),
            actionGuide: Array.isArray(data.actionGuide) ? data.actionGuide : [],
            avoidTip: String(data.avoidTip || ''),
            contextTag: String(data.contextTag || '일상'),
            guardianNote: String(data.guardianNote || ''),
            guideCompleted: Boolean(data.guideCompleted),
            isFavorite: Boolean(data.isFavorite),
            isShared: Boolean(data.isShared),
            recordedHour: Number(data.recordedHour ?? 12),
            audioDataUrl: sanitizeAudioDataUrl(data.audioDataUrl),
            repetitionCount:
              typeof data.repetitionCount === 'number' ? data.repetitionCount : undefined,
            averageIntervalSec:
              typeof data.averageIntervalSec === 'number' ? data.averageIntervalSec : undefined,
            pitchContour:
              typeof data.pitchContour === 'string' ? data.pitchContour : undefined,
            volumeTrend:
              typeof data.volumeTrend === 'string' ? data.volumeTrend : undefined,
            situationInterpretation:
              typeof data.situationInterpretation === 'string'
                ? data.situationInterpretation
                : undefined,
            emotionSignals: sanitizeEmotionSignals(data.emotionSignals),
            guardianChecks: sanitizeGuardianChecks(data.guardianChecks),
            createdAtMs,
          };
        });
        setLogs(nextLogs);
        setLogsLoading(false);
      },
      (error) => {
        setLogsLoading(false);
        handleFirestoreError(error, OperationType.LIST, logsPath);
      }
    );

    const alertPath = `users/${user.uid}/settings/alerts`;
    const unsubAlerts = onSnapshot(
      doc(db, alertPath),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setAlertSettings({
            userId: user.uid,
            dailyThreshold: Number(d.dailyThreshold ?? 8),
            anxietyBurstThreshold: Number(d.anxietyBurstThreshold ?? 3),
            nightAlertEnabled: Boolean(d.nightAlertEnabled ?? true),
            nightStartHour: Number(d.nightStartHour ?? 23),
            nightEndHour: Number(d.nightEndHour ?? 6),
            browserNotifyEnabled: Boolean(d.browserNotifyEnabled ?? false),
          });
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, alertPath);
      }
    );

    setCommunityLoading(true);
    const postsPath = 'communityPosts';
    const postsQuery = query(
      collection(db, postsPath),
      where('visibility', '==', 'public'),
      orderBy('createdAt', 'desc'),
      limit(40)
    );

    const unsubPosts = onSnapshot(
      postsQuery,
      async (snapshot) => {
        const nextPosts: CommunityPostItem[] = snapshot.docs.map((d) => {
          const data = d.data();
          const createdAtMs =
            data.createdAt && typeof data.createdAt.toMillis === 'function'
              ? data.createdAt.toMillis()
              : Date.now();
          return {
            id: d.id,
            authorId: String(data.authorId || ''),
            authorName: String(data.authorName || t('집사')),
            catName: String(data.catName || '고양이'),
            emotionKey: data.emotionKey || 'affection',
            emotionLabel: String(data.emotionLabel || '애정 · 기쁨'),
            matchedPatternId: String(data.matchedPatternId || 'greeting_chirrup'),
            matchedPatternName: String(data.matchedPatternName || ''),
            dominantHz: Number(data.dominantHz || 480),
            durationSec: Number(data.durationSec || 1.0),
            translation: String(data.translation || ''),
            story: String(data.story || ''),
            likesCount: Number(data.likesCount || 0),
            commentsCount: Number(data.commentsCount || 0),
            lastCommentId: data.lastCommentId ? String(data.lastCommentId) : undefined,
            visibility: 'public',
            audioDataUrl: sanitizeAudioDataUrl(data.audioDataUrl),
            createdAtMs,
          };
        });
        setCommunityPosts(nextPosts);
        setCommunityLoading(false);

        // Check user's likes for visible posts
        const nextLikes = new Set<string>();
        await Promise.all(
          nextPosts.map(async (p) => {
            try {
              const likeSnap = await getDoc(
                doc(db, 'communityPosts', p.id, 'likes', user.uid)
              );
              if (likeSnap.exists()) {
                nextLikes.add(p.id);
              }
            } catch {
              // ignore individual check failure
            }
          })
        );
        setLikedPostIds(nextLikes);
      },
      (error) => {
        setCommunityLoading(false);
        handleFirestoreError(error, OperationType.LIST, postsPath);
      }
    );

    return () => {
      unsubCats();
      unsubLogs();
      unsubAlerts();
      unsubPosts();
    };
  }, [authReady, user]);

  async function handleSignIn() {
    setAuthNotice(null);
    const inIframe = typeof window !== 'undefined' && window.self !== window.top;
    try {
      await signInWithPopup(auth, googleProvider);
      showToast(t('로그인되었습니다. 이제 일지와 커뮤니티를 이용할 수 있어요.'));
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      console.error('Firebase Auth signInWithPopup error:', code, err);

      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthNotice({
          title: t('로그인 허용 도메인 확인 필요'),
          message: t('현재 주소({host})가 Firebase 인증 허용 도메인에 등록되어 있지 않습니다. 개발 미리보기 주소에서 이용하거나 Firebase Console > Authentication > Settings > Authorized domains에 도메인을 추가해 주세요.', { host }),
          showNewTabLink: false,
        });
      } else if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        setAuthNotice({
          title: t('로그인 팝업이 차단되었습니다'),
          message: inIframe
            ? t('현재 미리보기 창(iframe) 내부에서 Google 로그인 팝업이 브라우저에 의해 차단되었습니다. 새 창에서 열면 팝업 로그인과 마이크 녹음을 모두 바로 사용하실 수 있습니다.')
            : t('브라우저에서 팝업 창이 차단되었습니다. 주소창의 팝업 차단을 허용한 뒤 다시 시도해 주세요.'),
          showNewTabLink: inIframe,
        });
      } else if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        setAuthNotice({
          title: t('로그인 팝업이 열리지 않았거나 닫혔습니다'),
          message: inIframe
            ? t('미리보기 환경에서는 보안 정책상 로그인 팝업이 바로 닫히거나 표시되지 않을 수 있습니다. 아래 버튼을 눌러 새 창에서 열어 로그인해 주세요.')
            : t('로그인 창이 완료 전에 닫혔습니다. 다시 시도해 주세요.'),
          showNewTabLink: inIframe,
        });
      } else {
        setAuthNotice({
          title: t('로그인에 실패했습니다'),
          message: t('Google 로그인 처리 중 오류가 발생했습니다{code}. 새 창에서 다시 열거나 잠시 후 시도해 주세요.', { code: code ? ` (${code})` : '' }),
          showNewTabLink: inIframe,
        });
      }
    }
  }

  async function handleSignOut() {
    await signOut(auth);
    setShowProfileModal(false);
    showToast(t('로그아웃되었습니다.'));
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const path = `users/${user.uid}`;
    try {
      await updateDoc(doc(db, path), {
        displayName: (profileDisplayName.trim() || t('다정한 집사')).slice(0, 60),
        catName: (profileCatName.trim() || t('모찌')).slice(0, 40),
        catBreed: profileCatBreed.trim().slice(0, 60),
        updatedAt: serverTimestamp(),
      });
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              displayName: profileDisplayName.trim() || prev.displayName,
              catName: profileCatName.trim() || prev.catName,
              catBreed: profileCatBreed.trim(),
            }
          : prev
      );
      setShowProfileModal(false);
      showToast(t('반려묘 프로필이 저장되었습니다.'));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  function checkAndTriggerThresholdAlert(newEmotionKey: string) {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayTotal =
      logs.filter((l) => l.createdAtMs >= startOfToday.getTime()).length + 1;

    if (todayTotal >= alertSettings.dailyThreshold) {
      const msg = t('오늘 울음 횟수({todayTotal}회)가 알림 기준({threshold}회)에 도달했습니다.', { todayTotal, threshold: alertSettings.dailyThreshold });
      showToast(msg);
      if (
        alertSettings.browserNotifyEnabled &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        new Notification(t('야옹번역실 빈도 알림'), { body: msg });
      }
      return;
    }

    if (newEmotionKey === 'anxiety' || newEmotionKey === 'distress') {
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      const anxietyTotal =
        logs.filter(
          (l) =>
            l.createdAtMs >= cutoff &&
            (l.emotionKey === 'anxiety' || l.emotionKey === 'distress')
        ).length + 1;
      if (anxietyTotal >= alertSettings.anxietyBurstThreshold) {
        const msg = t('24시간 내 불안·불편 감정이 {anxietyTotal}회 감지되었습니다.', { anxietyTotal });
        showToast(msg);
        if (
          alertSettings.browserNotifyEnabled &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          new Notification(t('야옹번역실 감정 주의 알림'), { body: msg });
        }
      }
    }
  }

  async function handleCreateCat(
    data: Omit<CatProfile, 'id' | 'userId' | 'createdAtMs'>
  ): Promise<string | undefined> {
    if (!user) return undefined;
    const catId = makeSafeId('cat');
    const catPath = `users/${user.uid}/cats/${catId}`;
    try {
      await setDoc(doc(db, catPath), {
        userId: user.uid,
        name: (data.name.trim() || t('야옹이')).slice(0, 40),
        ageYears: Math.min(35, Math.max(0, Math.round(Number(data.ageYears) || 0))),
        gender: data.gender === 'male' || data.gender === 'female' ? data.gender : 'unknown',
        personality: data.personality.trim().slice(0, 60),
        vocalHabit: data.vocalHabit.trim().slice(0, 60),
        healthNotes: data.healthNotes.trim().slice(0, 200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSelectedCatId(catId);
      showToast(t('{name} 프로필이 등록되었습니다.', { name: data.name }));
      return catId;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, catPath);
      return undefined;
    }
  }

  async function handleUpdateCat(
    catId: string,
    data: Omit<CatProfile, 'id' | 'userId' | 'createdAtMs'>
  ) {
    if (!user) return;
    const safeCatId = sanitizeFirestoreId(catId);
    if (!safeCatId) return;
    const catPath = `users/${user.uid}/cats/${safeCatId}`;
    try {
      await updateDoc(doc(db, catPath), {
        name: (data.name.trim() || t('야옹이')).slice(0, 40),
        ageYears: Math.min(35, Math.max(0, Math.round(Number(data.ageYears) || 0))),
        gender: data.gender === 'male' || data.gender === 'female' ? data.gender : 'unknown',
        personality: data.personality.trim().slice(0, 60),
        vocalHabit: data.vocalHabit.trim().slice(0, 60),
        healthNotes: data.healthNotes.trim().slice(0, 200),
        updatedAt: serverTimestamp(),
      });
      showToast(t('{name} 프로필이 수정되었습니다.', { name: data.name }));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, catPath);
    }
  }

  async function handleDeleteCat(catId: string) {
    if (!user) return;
    const safeCatId = sanitizeFirestoreId(catId);
    if (!safeCatId) return;
    const catPath = `users/${user.uid}/cats/${safeCatId}`;
    try {
      await deleteDoc(doc(db, catPath));
      if (selectedCatId === safeCatId) {
        const remaining = cats.filter((c) => c.id !== safeCatId);
        setSelectedCatId(remaining[0]?.id || null);
      }
      showToast(t('고양이 프로필이 삭제되었습니다.'));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, catPath);
    }
  }

  async function handleSaveToJournal(result: AnalysisResult, guardianNote: string) {
    if (!user) return;
    const logId = makeSafeId('log');
    const logPath = `users/${user.uid}/soundLogs/${logId}`;
    const safeActionGuide =
      result.actionGuide.length > 0
        ? result.actionGuide.slice(0, 5).map((s) => s.trim().slice(0, 160)).filter(Boolean)
        : [t('고양이를 부드럽게 쓰다듬어 주세요.')];
    if (safeActionGuide.length === 0) {
      safeActionGuide.push(t('주변 환경과 고양이의 행동을 함께 관찰해 주세요.'));
    }

    const safeAudioDataUrl = sanitizeAudioDataUrl(result.audioDataUrl);
    const safeCatId = sanitizeFirestoreId(result.catId);
    const safePatternId = sanitizeFirestoreId(result.matchedPatternId) || 'greeting_chirrup';
    const safeSignals = sanitizeEmotionSignals(result.emotionSignals);
    const safeChecks = sanitizeGuardianChecks(result.guardianChecks);
    const safeTranslation =
      (result.translation || result.headlineMessage || t('고양이 울음 분석')).trim().slice(0, 300) ||
      t('고양이 울음 분석');

    try {
      await setDoc(doc(db, logPath), {
        userId: user.uid,
        ...(safeCatId ? { catId: safeCatId } : {}),
        catName: (result.catName || profile?.catName || '모찌').trim().slice(0, 40) || '모찌',
        emotionKey: result.emotionKey,
        emotionLabel: (result.emotionLabel || t('감정 추정')).trim().slice(0, 40) || t('감정 추정'),
        matchedPatternId: safePatternId.slice(0, 64),
        matchedPatternName:
          (result.matchedPatternName || t('고양이 울음')).trim().slice(0, 80) || t('고양이 울음'),
        confidence: Math.min(100, Math.max(0, Math.round(result.similarityScore))),
        dominantHz: Math.min(8000, Math.max(20, Math.round(result.acoustics.dominantHz || 480))),
        durationSec: Math.min(120, Math.max(0.1, Number(result.acoustics.durationSec) || 1)),
        translation: safeTranslation,
        actionGuide: safeActionGuide,
        avoidTip: (result.avoidTip || '').trim().slice(0, 200),
        contextTag: (result.contextTag || '일상').trim().slice(0, 40),
        guardianNote: guardianNote.trim().slice(0, 500),
        guideCompleted: false,
        isFavorite: false,
        isShared: false,
        recordedHour: new Date().getHours(),
        repetitionCount: Math.min(
          50,
          Math.max(1, Math.round(Number(result.acoustics.repetitionCount) || 1))
        ),
        averageIntervalSec: Math.min(
          30,
          Math.max(0, Number(result.acoustics.averageIntervalSec) || 0)
        ),
        pitchContour: (result.acoustics.pitchContour || '').trim().slice(0, 40),
        volumeTrend: (result.acoustics.volumeTrend || '').trim().slice(0, 40),
        ...(result.situationInterpretation
          ? { situationInterpretation: result.situationInterpretation.trim().slice(0, 400) }
          : {}),
        ...(safeSignals ? { emotionSignals: safeSignals } : {}),
        ...(safeChecks ? { guardianChecks: safeChecks } : {}),
        ...(safeAudioDataUrl ? { audioDataUrl: safeAudioDataUrl } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(t('감정 일지에 기록되었습니다.'));
      checkAndTriggerThresholdAlert(result.emotionKey);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, logPath);
    }
  }

  async function handleUpdateLog(
    logId: string,
    updates: Partial<
      Pick<SoundLogItem, 'guardianNote' | 'contextTag' | 'guideCompleted' | 'isFavorite'>
    >
  ) {
    if (!user) return;
    const logPath = `users/${user.uid}/soundLogs/${logId}`;
    try {
      const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (updates.guardianNote !== undefined) {
        payload.guardianNote = updates.guardianNote.slice(0, 500);
      }
      if (updates.contextTag !== undefined) {
        payload.contextTag = updates.contextTag.slice(0, 40);
      }
      if (updates.guideCompleted !== undefined) {
        payload.guideCompleted = Boolean(updates.guideCompleted);
      }
      if (updates.isFavorite !== undefined) {
        payload.isFavorite = Boolean(updates.isFavorite);
      }
      await updateDoc(doc(db, logPath), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, logPath);
    }
  }

  async function handleDeleteLog(logId: string) {
    if (!user) return;
    const logPath = `users/${user.uid}/soundLogs/${logId}`;
    try {
      await deleteDoc(doc(db, logPath));
      showToast(t('일지 기록이 삭제되었습니다.'));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, logPath);
    }
  }

  async function handleShareResultToCommunity(result: AnalysisResult, story: string) {
    if (!user) return;
    const postId = makeSafeId('post');
    const postPath = `communityPosts/${postId}`;
    const safeAudioDataUrl = sanitizeAudioDataUrl(result.audioDataUrl);
    try {
      await setDoc(doc(db, postPath), {
        authorId: user.uid,
        authorName: (profile?.displayName || user.displayName || t('집사')).slice(0, 60),
        catName: (result.catName || profile?.catName || '모찌').slice(0, 40),
        emotionKey: result.emotionKey,
        emotionLabel: result.emotionLabel.slice(0, 40),
        matchedPatternId: result.matchedPatternId.slice(0, 64),
        matchedPatternName: result.matchedPatternName.slice(0, 80),
        dominantHz: Math.min(8000, Math.max(20, Math.round(result.acoustics.dominantHz))),
        durationSec: Math.min(120, Math.max(0.1, Number(result.acoustics.durationSec) || 1)),
        translation: result.translation.slice(0, 300),
        story: story.trim().slice(0, 400),
        likesCount: 0,
        commentsCount: 0,
        visibility: 'public',
        ...(safeAudioDataUrl ? { audioDataUrl: safeAudioDataUrl } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(t('커뮤니티에 공유되었습니다!'));
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, postPath);
    }
  }

  async function handleShareLogToCommunity(log: SoundLogItem, customStory?: string) {
    if (!user) return;
    const postId = makeSafeId('post');
    const postRef = doc(db, 'communityPosts', postId);
    const logRef = doc(db, 'users', user.uid, 'soundLogs', log.id);
    const safeAudioDataUrl = sanitizeAudioDataUrl(log.audioDataUrl);

    const storyText = (
      customStory ||
      log.guardianNote ||
      t('{catName}가 {contextTag} 상황에 이런 말을 들려주었어요.', {
        catName: log.catName,
        contextTag: t(log.contextTag),
      })
    ).slice(0, 400);

    try {
      const batch = writeBatch(db);
      batch.set(postRef, {
        authorId: user.uid,
        authorName: (profile?.displayName || user.displayName || t('집사')).slice(0, 60),
        catName: log.catName.slice(0, 40),
        emotionKey: log.emotionKey,
        emotionLabel: log.emotionLabel.slice(0, 40),
        matchedPatternId: log.matchedPatternId.slice(0, 64),
        matchedPatternName: log.matchedPatternName.slice(0, 80),
        dominantHz: Math.min(8000, Math.max(20, Math.round(log.dominantHz))),
        durationSec: Math.min(120, Math.max(0.1, Number(log.durationSec) || 1)),
        translation: log.translation.slice(0, 300),
        story: storyText,
        likesCount: 0,
        commentsCount: 0,
        visibility: 'public',
        ...(safeAudioDataUrl ? { audioDataUrl: safeAudioDataUrl } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(logRef, {
        isShared: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      showToast(t('일지 기록이 커뮤니티에 공유되었습니다!'));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `communityPosts/${postId}`);
    }
  }

  async function handleToggleLike(post: CommunityPostItem) {
    if (!user) return;
    const likeRef = doc(db, 'communityPosts', post.id, 'likes', user.uid);
    const postRef = doc(db, 'communityPosts', post.id);
    const alreadyLiked = likedPostIds.has(post.id);

    try {
      const batch = writeBatch(db);
      if (alreadyLiked) {
        batch.delete(likeRef);
        batch.update(postRef, {
          likesCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(likeRef, {
          userId: user.uid,
          createdAt: serverTimestamp(),
        });
        batch.update(postRef, {
          likesCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `communityPosts/${post.id}/likes/${user.uid}`);
    }
  }

  async function handleAddComment(postId: string, body: string) {
    if (!user) return;
    const commentId = makeSafeId('cmt');
    const commentRef = doc(db, 'communityPosts', postId, 'comments', commentId);
    const postRef = doc(db, 'communityPosts', postId);

    try {
      const batch = writeBatch(db);
      batch.set(commentRef, {
        authorId: user.uid,
        authorName: (profile?.displayName || user.displayName || t('집사')).slice(0, 60),
        body: body.slice(0, 300),
        postVisibility: 'public',
        createdAt: serverTimestamp(),
      });
      batch.update(postRef, {
        commentsCount: increment(1),
        lastCommentId: commentId,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `communityPosts/${postId}/comments/${commentId}`);
    }
  }

  async function handleDeletePost(postId: string) {
    if (!user) return;
    const postPath = `communityPosts/${postId}`;
    try {
      await deleteDoc(doc(db, postPath));
      showToast(t('공유된 게시글이 삭제되었습니다.'));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, postPath);
    }
  }

  async function handleSaveAlertSettings(
    next: Omit<AlertSettings, 'userId' | 'updatedAt'>
  ) {
    if (!user) return;
    const path = `users/${user.uid}/settings/alerts`;
    try {
      await setDoc(doc(db, path), {
        userId: user.uid,
        ...next,
        updatedAt: serverTimestamp(),
      });
      showToast(t('알림 기준이 저장되었습니다.'));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FDF9F5] text-[#3D2E28] pb-20 md:pb-0">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#FDF9F5]/92 backdrop-blur-md border-b border-[#EADFD4]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark (single line, no descriptor) */}
          <button
            type="button"
            onClick={() => navigateTab('studio')}
            className="flex items-center gap-2 text-lg font-bold tracking-tight text-[#3D2E28] whitespace-nowrap shrink-0"
          >
            <svg
              viewBox="0 0 24 24"
              className="w-6 h-6 text-[#D97757]"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 10V4l4 3h6l4-3v6a7 7 0 0 1-14 0Z" />
              <path d="M9 12h.01" />
              <path d="M15 12h.01" />
            </svg>
            <span>{t('야옹번역실')}</span>
          </button>

          {/* Zone 2: 5 Single-Line Navigation Links */}
          <nav
            aria-label={t('주요 메뉴')}
            className="hidden md:flex items-center gap-4 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => navigateTab(item.key)}
                  className={`py-2 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#D97757] text-[#3D2E28]'
                      : 'border-transparent text-[#6E5C54] hover:text-[#3D2E28]'
                  }`}
                >
                  {t(item.label)}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Language Switcher + 1 Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            <select
              data-lang-switcher="true"
              aria-label={t('언어 선택')}
              title={t('언어 선택')}
              value={lang}
              onChange={(e) => setLang(e.target.value as Language)}
              className="h-10 px-2 rounded-xl bg-white border border-[#EADFD4] text-xs font-medium text-[#3D2E28] focus:outline-none focus:ring-2 focus:ring-[#D97757]"
            >
              {LANGUAGES.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label}
                </option>
              ))}
            </select>
            {user ? (
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white border border-[#EADFD4] text-xs font-medium text-[#3D2E28] hover:bg-[#F7EFE7] transition-colors whitespace-nowrap shrink-0"
              >
                {t('{cat} 집사', { cat: t(profile?.catName || '모찌') })}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                {t('로그인')}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8">
        {activeTab === 'studio' && (
          <SoundAnalyzerView
            cats={cats}
            selectedCatId={selectedCatId}
            onSelectCat={(catId) => setSelectedCatId(catId)}
            onOpenCatManager={() => setShowCatModal(true)}
            logs={logs}
            defaultCatName={t(profile?.catName || '야옹이')}
            isSignedIn={Boolean(user)}
            onSaveToJournal={handleSaveToJournal}
            onShareToCommunity={handleShareResultToCommunity}
            onRequestSignIn={() => void handleSignIn()}
            externalSamplePattern={pendingSamplePattern}
            onClearExternalSample={() => setPendingSamplePattern(null)}
          />
        )}

        {activeTab === 'database' && (
          <VocalDatabaseView
            onTestPatternInStudio={(pattern) => {
              setPendingSamplePattern(pattern);
              setActiveTab('studio');
            }}
          />
        )}

        {activeTab === 'journal' && (
          <SoundJournalView
            logs={logs}
            cats={cats}
            loading={logsLoading}
            isSignedIn={Boolean(user)}
            onRequestSignIn={() => void handleSignIn()}
            onUpdateLog={handleUpdateLog}
            onDeleteLog={handleDeleteLog}
            onShareLogToCommunity={(log) => handleShareLogToCommunity(log)}
            onGoToStudio={() => setActiveTab('studio')}
          />
        )}

        {activeTab === 'alerts' && (
          <AlertsAndFrequencyView
            logs={logs}
            cats={cats}
            settings={alertSettings}
            isSignedIn={Boolean(user)}
            onRequestSignIn={() => void handleSignIn()}
            onSaveSettings={handleSaveAlertSettings}
            onGoToStudio={() => setActiveTab('studio')}
          />
        )}

        {activeTab === 'community' && (
          <CommunityView
            posts={communityPosts}
            likedPostIds={likedPostIds}
            loading={communityLoading}
            isSignedIn={Boolean(user)}
            currentUid={user?.uid || null}
            recentLogs={logs}
            onRequestSignIn={() => void handleSignIn()}
            onToggleLike={handleToggleLike}
            onAddComment={handleAddComment}
            onDeletePost={handleDeletePost}
            onShareLogToCommunity={handleShareLogToCommunity}
          />
        )}

        {activeTab === 'guide' && (
          <CatCareGuideView
            onGoToStudio={() => navigateTab('studio')}
            onTestPattern={(pattern) => {
              setPendingSamplePattern(pattern);
              navigateTab('studio');
            }}
          />
        )}

        {(activeTab === 'about' || activeTab === 'privacy' || activeTab === 'terms') && (
          <LegalInfoView
            section={activeTab}
            onChangeSection={(nextTab) => navigateTab(nextTab)}
          />
        )}

        {activeTab === 'promo' && <PromoVideoStudioView />}
      </main>

      {/* Policy-Compliant Footer & Family Sites (Visible on Desktop & Mobile) */}
      <footer className="border-t border-[#EADFD4] bg-[#FDF9F5] py-6 pb-24 md:pb-8 mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-5 text-xs text-[#6E5C54]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="font-medium text-[#3D2E28]">
                {t('야옹번역실 · 반려묘 울음소리 음향 분석 및 케어 일지')}
              </p>
              <p>
                {t('본 서비스의 분석 결과는 참고 정보이며 수의학적 진단을 대체하지 않습니다. 지속적인 이상 울음 시 수의사 상담을 권장합니다.')}
              </p>
            </div>
            <nav aria-label={t('사이트 정보 및 정책')} className="flex flex-wrap items-center gap-4 shrink-0">
              <button
                type="button"
                onClick={() => navigateTab('guide')}
                className={`hover:text-[#3D2E28] whitespace-nowrap ${
                  activeTab === 'guide' ? 'font-semibold text-[#D97757]' : ''
                }`}
              >
                {t('고양이 울음 가이드')}
              </button>
              <button
                type="button"
                onClick={() => navigateTab('about')}
                className={`hover:text-[#3D2E28] whitespace-nowrap ${
                  activeTab === 'about' ? 'font-semibold text-[#D97757]' : ''
                }`}
              >
                {t('서비스 소개')}
              </button>
              <button
                type="button"
                onClick={() => navigateTab('privacy')}
                className={`hover:text-[#3D2E28] whitespace-nowrap ${
                  activeTab === 'privacy' ? 'font-semibold text-[#D97757]' : ''
                }`}
              >
                {t('개인정보처리방침')}
              </button>
              <button
                type="button"
                onClick={() => navigateTab('terms')}
                className={`hover:text-[#3D2E28] whitespace-nowrap ${
                  activeTab === 'terms' ? 'font-semibold text-[#D97757]' : ''
                }`}
              >
                {t('이용약관 · 면책고지')}
              </button>
              <button
                type="button"
                onClick={() => navigateTab('promo')}
                className={`hover:text-[#3D2E28] whitespace-nowrap ${
                  activeTab === 'promo' ? 'font-semibold text-[#D97757]' : ''
                }`}
              >
                {t('5컷 홍보 스튜디오')}
              </button>
            </nav>
          </div>

          <div className="pt-4 border-t border-[#EADFD4] flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4">
            <span className="font-medium text-[#3D2E28] whitespace-nowrap shrink-0">
              {t('추천 패밀리 사이트')}
            </span>
            <nav aria-label={t('추천 패밀리 사이트')} className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {FAMILY_SITES.map((site) => (
                <a
                  key={site.url}
                  href={site.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#6E5C54] hover:text-[#D97757] underline-offset-4 hover:underline transition-colors whitespace-nowrap"
                >
                  {t(site.name)}
                </a>
              ))}
            </nav>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation Bar (<= 15% viewport height, 44px+ hitboxes) */}
      <nav
        aria-label={t('모바일 하단 메뉴')}
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FDF9F5]/95 backdrop-blur-md border-t border-[#EADFD4] grid grid-cols-6 h-16"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => navigateTab(item.key)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active ? 'text-[#D97757]' : 'text-[#6E5C54]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-full px-1">{t(item.label)}</span>
            </button>
          );
        })}
      </nav>

      {/* Guardian & Cat Profile Modal */}
      {showProfileModal && user && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-modal-title"
          className="fixed inset-0 z-50 bg-[#2C1F1A]/40 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#EADFD4] rounded-3xl max-w-md w-full p-6 sm:p-7 space-y-5">
            <div className="flex items-center justify-between">
              <h2 id="profile-modal-title" className="text-lg font-semibold text-[#3D2E28]">
                {t('반려묘 및 집사 프로필')}
              </h2>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                aria-label={t('닫기')}
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#6E5C54] hover:bg-[#FDF9F5]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#6E5C54] mb-1">
                  {t('집사 닉네임 (커뮤니티 표시)')}
                </label>
                <input
                  type="text"
                  maxLength={60}
                  required
                  value={t(profileDisplayName)}
                  onChange={(e) => setProfileDisplayName(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E5C54] mb-1">
                  {t('고양이 이름')}
                </label>
                <input
                  type="text"
                  maxLength={40}
                  required
                  value={t(profileCatName)}
                  onChange={(e) => setProfileCatName(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E5C54] mb-1">
                  {t('묘종 (선택)')}
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={profileCatBreed}
                  onChange={(e) => setProfileCatBreed(e.target.value)}
                  placeholder={t('예: 코리안 숏헤어, 러시안 블루')}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm"
                />
              </div>

              <div className="p-3.5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#3D2E28]">{t('우리 집 고양이 여러 마리 관리')}</p>
                  <p className="text-[11px] text-[#6E5C54] mt-0.5">
                    {t('등록된 고양이 {count}마리 · 성격·울음 습관 설정', { count: cats.length })}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileModal(false);
                    setShowCatModal(true);
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white border border-[#EADFD4] text-xs font-medium text-[#D97757] hover:bg-[#FCE8DB]/40 whitespace-nowrap"
                >
                  {t('관리 열기')}
                </button>
              </div>

              <div className="pt-2 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-xs font-medium text-[#6E5C54] hover:text-[#3D2E28] inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {t('로그아웃')}
                </button>

                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-sm font-medium whitespace-nowrap"
                >
                  {t('저장하기')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Multi-Cat Profile Manager Modal */}
      {user && (
        <CatProfileModal
          open={showCatModal}
          cats={cats}
          selectedCatId={selectedCatId}
          logs={logs}
          onClose={() => setShowCatModal(false)}
          onSelectCat={(catId) => setSelectedCatId(catId)}
          onCreateCat={handleCreateCat}
          onUpdateCat={handleUpdateCat}
          onDeleteCat={handleDeleteCat}
        />
      )}

      {/* Auth Blocked / Guidance Dialog */}
      {authNotice && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-notice-title"
          className="fixed inset-0 z-50 bg-[#2C1F1A]/40 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#EADFD4] rounded-3xl max-w-md w-full p-6 sm:p-7 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h2 id="auth-notice-title" className="text-lg font-semibold text-[#3D2E28]">
                {authNotice.title}
              </h2>
              <button
                type="button"
                onClick={() => setAuthNotice(null)}
                aria-label={t('닫기')}
                className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-[#6E5C54] hover:bg-[#FDF9F5]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-[#6E5C54] leading-relaxed">{authNotice.message}</p>

            <div className="pt-2 flex flex-wrap items-center justify-end gap-2.5">
              {authNotice.showNewTabLink && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setAuthNotice(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-sm font-medium inline-flex items-center justify-center whitespace-nowrap"
                >
                  {t('새 창에서 열어 로그인하기')}
                </a>
              )}
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm font-medium text-[#3D2E28] hover:bg-[#F7EFE7] whitespace-nowrap"
              >
                {t('다시 시도')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Non-intrusive Toast */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 bg-[#3D2E28] text-white text-xs sm:text-sm px-4 py-3 rounded-2xl shadow-lg max-w-sm"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <ErrorBoundary>
        <MainApp />
      </ErrorBoundary>
    </I18nProvider>
  );
}
