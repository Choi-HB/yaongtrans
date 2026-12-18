import React, { useEffect, useMemo, useState } from 'react';
import { Bell, Check, AlertTriangle, Moon, LogIn } from 'lucide-react';
import type { AlertSettings, CatProfile, EmotionKey, SoundLogItem } from '../types';
import { EMOTION_STYLES, getPatternById } from '../data/catVocalDatabase';
import { useI18n } from '../i18n';

interface AlertsAndFrequencyViewProps {
  logs: SoundLogItem[];
  cats: CatProfile[];
  settings: AlertSettings;
  isSignedIn: boolean;
  onRequestSignIn: () => void;
  onSaveSettings: (next: Omit<AlertSettings, 'userId' | 'updatedAt'>) => Promise<void>;
  onGoToStudio: () => void;
}

function isHourInNightWindow(hour: number, startHour: number, endHour: number): boolean {
  if (startHour === endHour) return false;
  if (startHour < endHour) {
    return hour >= startHour && hour < endHour;
  }
  return hour >= startHour || hour < endHour;
}

function getTimeBucketLabel(hour: number): string {
  if (hour >= 6 && hour < 12) return '오전 (06–12시)';
  if (hour >= 12 && hour < 18) return '오후 (12–18시)';
  if (hour >= 18 && hour < 23) return '저녁 (18–23시)';
  return '심야·새벽 (23–06시)';
}

export const AlertsAndFrequencyView: React.FC<AlertsAndFrequencyViewProps> = ({
  logs,
  cats,
  settings,
  isSignedIn,
  onRequestSignIn,
  onSaveSettings,
  onGoToStudio,
}) => {
  const { t } = useI18n();
  const [catFilter, setCatFilter] = useState<string>('all');
  const [dailyThreshold, setDailyThreshold] = useState(settings.dailyThreshold);
  const [anxietyBurstThreshold, setAnxietyBurstThreshold] = useState(
    settings.anxietyBurstThreshold
  );
  const [nightAlertEnabled, setNightAlertEnabled] = useState(settings.nightAlertEnabled);
  const [nightStartHour, setNightStartHour] = useState(settings.nightStartHour);
  const [nightEndHour, setNightEndHour] = useState(settings.nightEndHour);
  const [browserNotifyEnabled, setBrowserNotifyEnabled] = useState(
    settings.browserNotifyEnabled
  );

  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [notifyStatusMsg, setNotifyStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    setDailyThreshold(settings.dailyThreshold);
    setAnxietyBurstThreshold(settings.anxietyBurstThreshold);
    setNightAlertEnabled(settings.nightAlertEnabled);
    setNightStartHour(settings.nightStartHour);
    setNightEndHour(settings.nightEndHour);
    setBrowserNotifyEnabled(settings.browserNotifyEnabled);
  }, [settings]);

  const catOptions = useMemo(() => {
    const names = new Set<string>(cats.map((c) => c.name));
    for (const log of logs) {
      if (log.catName) names.add(log.catName);
    }
    return Array.from(names);
  }, [cats, logs]);

  const scopedLogs = useMemo(() => {
    if (catFilter === 'all') return logs;
    return logs.filter((l) => l.catName === catFilter);
  }, [logs, catFilter]);

  // 7-day daily frequency breakdown
  const dailySeries = useMemo(() => {
    const days: { key: string; label: string; count: number; anxietyCount: number }[] = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const label = i === 0 ? '오늘' : `${d.getMonth() + 1}/${d.getDate()}`;
      days.push({ key, label, count: 0, anxietyCount: 0 });
    }

    for (const log of scopedLogs) {
      const d = new Date(log.createdAtMs);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const bucket = days.find((item) => item.key === key);
      if (bucket) {
        bucket.count += 1;
        if (log.emotionKey === 'anxiety' || log.emotionKey === 'distress') {
          bucket.anxietyCount += 1;
        }
      }
    }
    return days;
  }, [scopedLogs]);

  const emotionLabelFor = (key: EmotionKey, fallback: string) =>
    t(EMOTION_STYLES[key]?.label || fallback);

  // 24-hour distribution
  const hourlySeries = useMemo(() => {
    const hours = Array.from({ length: 24 }, (_, h) => ({
      hour: h,
      count: 0,
      isNight:
        nightAlertEnabled && isHourInNightWindow(h, nightStartHour, nightEndHour),
    }));
    for (const log of scopedLogs) {
      const h = Math.min(23, Math.max(0, log.recordedHour));
      hours[h].count += 1;
    }
    return hours;
  }, [scopedLogs, nightAlertEnabled, nightStartHour, nightEndHour]);

  // Emotion distribution
  const emotionBreakdown = useMemo(() => {
    const counts: Record<EmotionKey, number> = {
      affection: 0,
      hunger: 0,
      play: 0,
      curiosity: 0,
      demand: 0,
      anxiety: 0,
      distress: 0,
    };
    for (const log of scopedLogs) {
      if (counts[log.emotionKey] !== undefined) {
        counts[log.emotionKey] += 1;
      }
    }
    const total = Math.max(1, scopedLogs.length);
    return (Object.keys(counts) as EmotionKey[]).map((key) => ({
      key,
      label: EMOTION_STYLES[key].label,
      count: counts[key],
      pct: scopedLogs.length === 0 ? 0 : Math.round((counts[key] / total) * 100),
      accentHex: EMOTION_STYLES[key].accentHex,
    }));
  }, [scopedLogs]);

  // Most frequent vocal pattern
  const topPatternSummary = useMemo(() => {
    if (scopedLogs.length === 0) return null;
    const map = new Map<string, number>();
    for (const l of scopedLogs) {
      const key = l.matchedPatternId || l.matchedPatternName;
      map.set(key, (map.get(key) || 0) + 1);
    }
    let bestId = '';
    let bestCount = 0;
    for (const [id, count] of map.entries()) {
      if (count > bestCount) {
        bestCount = count;
        bestId = id;
      }
    }
    return { name: getPatternById(bestId).name, count: bestCount };
  }, [scopedLogs]);

  // Baseline (older logs) vs Recent (latest up to 5 logs) comparison
  const baselineVsRecent = useMemo(() => {
    if (scopedLogs.length < 4) {
      return { ready: false as const, count: scopedLogs.length };
    }
    const recentSlice = scopedLogs.slice(0, Math.min(5, Math.floor(scopedLogs.length / 2)));
    const baselineSlice = scopedLogs.slice(recentSlice.length);

    const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);
    const recentAvgHz = Math.round(avg(recentSlice.map((l) => l.dominantHz)));
    const baseAvgHz = Math.round(avg(baselineSlice.map((l) => l.dominantHz)));
    const recentAvgDur = Number(avg(recentSlice.map((l) => l.durationSec)).toFixed(2));
    const baseAvgDur = Number(avg(baselineSlice.map((l) => l.durationSec)).toFixed(2));

    return {
      ready: true as const,
      recentCount: recentSlice.length,
      baseCount: baselineSlice.length,
      recentAvgHz,
      baseAvgHz,
      hzDiff: recentAvgHz - baseAvgHz,
      recentAvgDur,
      baseAvgDur,
      durDiff: Number((recentAvgDur - baseAvgDur).toFixed(2)),
    };
  }, [scopedLogs]);

  // Recurring behavioral pattern summary (TimeWindow + Context + Emotion)
  const recurringPatterns = useMemo(() => {
    const comboCounts = new Map<string, { label: string; count: number }>();
    for (const l of scopedLogs) {
      const timeSlot = t(getTimeBucketLabel(l.recordedHour));
      const label = `${timeSlot} · ${t(l.contextTag)} · ${t(EMOTION_STYLES[l.emotionKey]?.label || l.emotionLabel)}`;
      const existing = comboCounts.get(label);
      if (existing) {
        existing.count += 1;
      } else {
        comboCounts.set(label, { label, count: 1 });
      }
    }
    return Array.from(comboCounts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);
  }, [scopedLogs]);

  const todayCount = dailySeries[dailySeries.length - 1]?.count ?? 0;
  const last24hAnxietyCount = useMemo(() => {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    return scopedLogs.filter(
      (l) =>
        l.createdAtMs >= cutoff &&
        (l.emotionKey === 'anxiety' || l.emotionKey === 'distress')
    ).length;
  }, [scopedLogs]);

  const nightCount = useMemo(() => {
    if (!nightAlertEnabled) return 0;
    return scopedLogs.filter((l) =>
      isHourInNightWindow(l.recordedHour, nightStartHour, nightEndHour)
    ).length;
  }, [scopedLogs, nightAlertEnabled, nightStartHour, nightEndHour]);

  const activeAlerts = useMemo(() => {
    const list: string[] = [];
    if (todayCount >= dailyThreshold) {
      list.push(
        t('오늘 울음소리 기록({todayCount}회)이 설정한 일일 기준({threshold}회)에 도달했습니다.', {
          todayCount,
          threshold: dailyThreshold,
        })
      );
    }
    if (last24hAnxietyCount >= anxietyBurstThreshold) {
      list.push(
        t('최근 24시간 내 불안·불편 감정이 {count}회 감지되었습니다 (기준 {threshold}회).', {
          count: last24hAnxietyCount,
          threshold: anxietyBurstThreshold,
        })
      );
    }
    if (nightAlertEnabled && nightCount > 0) {
      list.push(
        t('설정한 야간 시간대({start}시–{end}시)에 총 {count}회의 울음이 기록되었습니다.', {
          start: String(nightStartHour).padStart(2, '0'),
          end: String(nightEndHour).padStart(2, '0'),
          count: nightCount,
        })
      );
    }
    return list;
  }, [
    todayCount,
    dailyThreshold,
    last24hAnxietyCount,
    anxietyBurstThreshold,
    nightAlertEnabled,
    nightCount,
    nightStartHour,
    nightEndHour,
  ]);

  const maxDailyChart = Math.max(dailyThreshold + 2, ...dailySeries.map((d) => d.count), 5);
  const maxHourlyChart = Math.max(...hourlySeries.map((h) => h.count), 3);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!isSignedIn) {
      onRequestSignIn();
      return;
    }
    setSaving(true);
    setSavedToast(false);
    try {
      await onSaveSettings({
        dailyThreshold: Math.min(100, Math.max(1, Number(dailyThreshold) || 8)),
        anxietyBurstThreshold: Math.min(50, Math.max(1, Number(anxietyBurstThreshold) || 3)),
        nightAlertEnabled,
        nightStartHour: Math.min(23, Math.max(0, Number(nightStartHour))),
        nightEndHour: Math.min(23, Math.max(0, Number(nightEndHour))),
        browserNotifyEnabled,
      });
      setSavedToast(true);
      window.setTimeout(() => setSavedToast(false), 3000);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleBrowserNotify(checked: boolean) {
    setNotifyStatusMsg(null);
    if (!checked) {
      setBrowserNotifyEnabled(false);
      return;
    }
    if (!('Notification' in window)) {
      setNotifyStatusMsg(t('현재 브라우저에서는 데스크톱 알림을 지원하지 않습니다.'));
      setBrowserNotifyEnabled(false);
      return;
    }
    if (Notification.permission === 'granted') {
      setBrowserNotifyEnabled(true);
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      setBrowserNotifyEnabled(true);
      new Notification(t('야옹번역실 알림이 켜졌습니다'), {
        body: t('설정한 울음 빈도 기준을 넘으면 바로 알려드릴게요.'),
      });
    } else {
      setBrowserNotifyEnabled(false);
      setNotifyStatusMsg(t('브라우저 알림 권한이 차단되어 있어 인앱 알림으로 안내합니다.'));
    }
  }

  function sendTestNotification() {
    setNotifyStatusMsg(null);
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(t('야옹번역실 빈도 테스트 알림'), {
        body: t('현재 오늘 기록 {todayCount}회 · 일일 알림 기준 {threshold}회입니다.', {
          todayCount,
          threshold: dailyThreshold,
        }),
      });
      setNotifyStatusMsg(t('브라우저 알림을 전송했습니다.'));
    } else {
      setNotifyStatusMsg(
        t('인앱 알림 테스트: 일일 기준 {daily}회 / 불안 감지 기준 {anxiety}회 설정 확인됨', {
          daily: dailyThreshold,
          anxiety: anxietyBurstThreshold,
        })
      );
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#EADFD4]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#3D2E28]">
            {t('울음소리 빈도 통계 및 알림 설정')}
          </h1>
          <p className="text-sm text-[#6E5C54] mt-1.5">
            {t('고양이별 평소 울음과 최근 울음 변화를 비교하고 시간대별 반복 패턴과 알림 기준을 확인하세요.')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {catOptions.length > 0 && (
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              aria-label={t('고양이별 통계 선택')}
              className="h-11 px-3.5 rounded-xl bg-white border border-[#EADFD4] text-xs font-medium text-[#3D2E28]"
            >
              <option value="all">{t('전체 고양이 통계')}</option>
              {catOptions.map((name) => (
                <option key={name} value={name}>
                  {t('{name} 통계', { name })}
                </option>
              ))}
            </select>
          )}
          {!isSignedIn && (
            <button
              type="button"
              onClick={onRequestSignIn}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <LogIn className="w-4 h-4" />
              {t('로그인하여 내 기록 연동하기')}
            </button>
          )}
        </div>
      </div>

      {/* Active Threshold Alerts */}
      {activeAlerts.length > 0 && (
        <div
          role="status"
          className="rounded-3xl p-5 bg-[#FDF2D0] border border-[#EEDB9E] space-y-2"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[#664611]">
            <AlertTriangle className="w-4 h-4" />
            {t('설정된 울음 빈도 알림 감지됨')}
          </div>
          <ul className="space-y-1 text-sm text-[#664611]">
            {activeAlerts.map((msg, idx) => (
              <li key={idx}>· {msg}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#EADFD4] rounded-2xl p-5">
          <p className="text-xs text-[#6E5C54]">{t('오늘 기록된 울음')}</p>
          <p className="text-2xl font-semibold font-mono-tabular text-[#3D2E28] mt-1">
            {t('{count}회', { count: todayCount })}
          </p>
        </div>
        <div className="bg-white border border-[#EADFD4] rounded-2xl p-5">
          <p className="text-xs text-[#6E5C54]">{t('가장 많은 울음 유형')}</p>
          <p className="text-base font-semibold text-[#D97757] mt-1.5 truncate">
            {topPatternSummary ? t(topPatternSummary.name) : t('기록 부족')}
          </p>
          {topPatternSummary && (
            <p className="text-xs font-mono-tabular text-[#6E5C54] mt-0.5">
              {t('총 {count}회 감지', { count: topPatternSummary.count })}
            </p>
          )}
        </div>
        <div className="bg-white border border-[#EADFD4] rounded-2xl p-5">
          <p className="text-xs text-[#6E5C54]">{t('24시간 내 불안·불편')}</p>
          <p className="text-2xl font-semibold font-mono-tabular text-[#7A6396] mt-1">
            {t('{count}회', { count: last24hAnxietyCount })}
          </p>
        </div>
        <div className="bg-white border border-[#EADFD4] rounded-2xl p-5">
          <p className="text-xs text-[#6E5C54]">{t('야간 시간대 누적')}</p>
          <p className="text-2xl font-semibold font-mono-tabular text-[#4C7A94] mt-1">
            {nightAlertEnabled ? t('{count}회', { count: nightCount }) : t('꺼짐')}
          </p>
        </div>
      </div>

      {/* Baseline vs Recent Comparison & Recurring Pattern Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-[#EADFD4] rounded-3xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#3D2E28]">
              {t('평소 울음소리와 최근 울음소리 비교')}
            </h2>
            <p className="text-xs text-[#6E5C54] mt-0.5">
              {t('일지에 누적 저장된 기록을 바탕으로 평소 평균과 최근 경향을 비교합니다.')}
            </p>
          </div>

          {!baselineVsRecent.ready ? (
            <div className="p-4 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] text-sm text-[#6E5C54]">
              {t('현재 {count}건의 기록이 있습니다. 평소 울음과 최근 변화를 비교하려면 최소 4건 이상의 기록이 필요합니다.', { count: baselineVsRecent.count })}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-1">
                <span className="text-xs text-[#6E5C54]">{t('평균 주 주파수 변화')}</span>
                <p className="text-lg font-semibold font-mono-tabular text-[#3D2E28]">
                  {baselineVsRecent.recentAvgHz} Hz{' '}
                  <span className="text-xs font-normal text-[#D97757]">
                    ({baselineVsRecent.hzDiff >= 0 ? `+${baselineVsRecent.hzDiff}` : baselineVsRecent.hzDiff} Hz)
                  </span>
                </p>
                <p className="text-xs text-[#8B766C]">
                  {t('이전 {count}건 평균 {hz} Hz 대비', { count: baselineVsRecent.baseCount, hz: baselineVsRecent.baseAvgHz })}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-1">
                <span className="text-xs text-[#6E5C54]">{t('평균 울음 길이 변화')}</span>
                <p className="text-lg font-semibold font-mono-tabular text-[#3D2E28]">
                  {t('{value}초', { value: baselineVsRecent.recentAvgDur })}{' '}
                  <span className="text-xs font-normal text-[#D97757]">
                    ({t('{value}초', { value: baselineVsRecent.durDiff >= 0 ? `+${baselineVsRecent.durDiff}` : `${baselineVsRecent.durDiff}` })})
                  </span>
                </p>
                <p className="text-xs text-[#8B766C]">
                  {t('이전 평균 {value}초 대비', { value: baselineVsRecent.baseAvgDur })}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-[#EADFD4] rounded-3xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#3D2E28]">
              {t('반복적인 행동 · 상황 패턴 분석')}
            </h2>
            <p className="text-xs text-[#6E5C54] mt-0.5">
              {t('시간대, 상황 태그, 추정 감정이 함께 반복된 주요 패턴입니다.')}
            </p>
          </div>

          {recurringPatterns.length === 0 ? (
            <div className="p-4 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] text-sm text-[#6E5C54]">
              {t('아직 누적된 기록이 없어 반복 패턴을 계산할 수 없습니다.')}
            </div>
          ) : (
            <ul className="space-y-2.5">
              {recurringPatterns.map((item, idx) => (
                <li
                  key={item.label}
                  className="p-3.5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] flex items-center justify-between gap-3 text-xs sm:text-sm"
                >
                  <span className="text-[#3D2E28]">
                    <strong className="font-mono-tabular text-[#D97757] mr-2">0{idx + 1}.</strong>
                    {item.label}
                  </span>
                  <span className="font-mono-tabular text-xs font-semibold text-[#6E5C54] shrink-0">
                    {t('{count}회', { count: item.count })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Chart 1: 7-Day Frequency vs Alert Threshold */}
        <div className="lg:col-span-7 bg-white border border-[#EADFD4] rounded-3xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#3D2E28]">
                {t('최근 7일 울음소리 빈도 및 알림 기준선')}
              </h2>
              <p className="text-xs text-[#6E5C54] mt-0.5">
                {t('점선은 일일 경고 기준({threshold}회)이며, 기준을 넘은 날은 코랄색으로 강조됩니다.', { threshold: dailyThreshold })}
              </p>
            </div>
            {scopedLogs.length === 0 && (
              <button
                type="button"
                onClick={onGoToStudio}
                className="text-xs font-medium text-[#D97757] hover:underline whitespace-nowrap"
              >
                {t('소리 기록 추가하기')}
              </button>
            )}
          </div>

          <div className="relative pt-4">
            <svg
              viewBox="0 0 560 220"
              className="w-full h-56 overflow-visible"
              role="img"
              aria-label={t('최근 7일 고양이 울음소리 빈도 막대 그래프')}
            >
              {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                const y = 180 - ratio * 150;
                const val = Math.round(maxDailyChart * ratio);
                return (
                  <g key={idx}>
                    <line
                      x1="36"
                      y1={y}
                      x2="544"
                      y2={y}
                      stroke="#EFE5DC"
                      strokeWidth="1"
                    />
                    <text
                      x="28"
                      y={y + 4}
                      textAnchor="end"
                      className="fill-[#8B766C] text-[10px]"
                      style={{ fontFamily: 'JetBrains Mono, monospace' }}
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {(() => {
                const thresholdY = 180 - (dailyThreshold / maxDailyChart) * 150;
                return (
                  <g>
                    <line
                      x1="36"
                      y1={thresholdY}
                      x2="544"
                      y2={thresholdY}
                      stroke="#D97757"
                      strokeWidth="1.5"
                      strokeDasharray="5 4"
                    />
                    <text
                      x="544"
                      y={thresholdY - 6}
                      textAnchor="end"
                      className="fill-[#D97757] text-[11px] font-medium"
                    >
                      {t('알림 기준 {threshold}회', { threshold: dailyThreshold })}
                    </text>
                  </g>
                );
              })()}

              {dailySeries.map((day, idx) => {
                const slotW = (544 - 48) / 7;
                const barW = 34;
                const x = 48 + idx * slotW + (slotW - barW) / 2;
                const barH = Math.max(4, (day.count / maxDailyChart) * 150);
                const y = 180 - barH;
                const exceeded = day.count >= dailyThreshold;
                return (
                  <g key={day.key}>
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx="8"
                      fill={exceeded ? '#D97757' : '#F2C9B2'}
                    />
                    <text
                      x={x + barW / 2}
                      y={y - 6}
                      textAnchor="middle"
                      className="fill-[#3D2E28] text-[11px] font-medium"
                      style={{ fontFamily: 'JetBrains Mono, monospace' }}
                    >
                      {day.count}
                    </text>
                    <text
                      x={x + barW / 2}
                      y="202"
                      textAnchor="middle"
                      className="fill-[#6E5C54] text-[11px]"
                    >
                      {t(day.label)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Chart 2: 24-Hour Vocalization Rhythm + Night Zone */}
        <div className="lg:col-span-5 bg-white border border-[#EADFD4] rounded-3xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#3D2E28]">
                {t('24시간 시간대별 울음 리듬')}
              </h2>
              <p className="text-xs text-[#6E5C54] mt-0.5">
                {t('보라빛 막대는 설정된 야간 알림 구간({start}시–{end}시)입니다.', {
                  start: String(nightStartHour).padStart(2, '0'),
                  end: String(nightEndHour).padStart(2, '0'),
                })}
              </p>
            </div>
            <Moon className="w-4 h-4 text-[#7A6396] shrink-0 mt-1" />
          </div>

          <div className="bg-[#FDF9F5] border border-[#EADFD4] rounded-2xl p-4">
            <div className="h-40 flex items-end gap-1">
              {hourlySeries.map((slot) => {
                const heightPct =
                  slot.count === 0
                    ? 6
                    : Math.max(14, Math.round((slot.count / maxHourlyChart) * 100));
                return (
                  <div
                    key={slot.hour}
                    title={t('{hour}시: {count}회', { hour: slot.hour, count: slot.count })}
                    className="flex-1 h-full flex flex-col justify-end items-center"
                  >
                    <div
                      className="w-full rounded-t-md transition-all"
                      style={{
                        height: `${heightPct}%`,
                        backgroundColor:
                          slot.count === 0
                            ? slot.isNight
                              ? '#E6DFF0'
                              : '#EFE5DC'
                            : slot.isNight
                              ? '#7A6396'
                              : '#C58B2A',
                      }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between text-[11px] font-mono-tabular text-[#6E5C54] mt-2">
              <span>{t('00시')}</span>
              <span>{t('06시')}</span>
              <span>{t('12시')}</span>
              <span>{t('18시')}</span>
              <span>{t('23시')}</span>
            </div>
          </div>

          {/* Emotion Breakdown Bars */}
          <div className="space-y-2.5 pt-2">
            <p className="text-xs font-medium text-[#6E5C54]">{t('감정 유형별 분포')}</p>
            {emotionBreakdown.map((item) => (
              <div key={item.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#3D2E28]">{t(item.label)}</span>
                  <span className="font-mono-tabular text-[#6E5C54]">
                    {t('{count}회 ({pct}%)', { count: item.count, pct: item.pct })}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#F7EFE7] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${item.pct > 0 ? Math.max(6, item.pct) : 0}%`,
                      backgroundColor: item.accentHex,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Alert Settings Form */}
      <form
        onSubmit={(e) => void handleSaveSettings(e)}
        className="bg-white border border-[#EADFD4] rounded-3xl p-6 sm:p-8 space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#EADFD4]">
          <div>
            <h2 className="text-lg font-semibold text-[#3D2E28] flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#D97757]" />
              {t('빈도 알림 기준 설정')}
            </h2>
            <p className="text-xs text-[#6E5C54] mt-1">
              {t('설정을 변경하면 위 빈도 그래프의 알림 기준선과 야간 구간이 즉시 반영됩니다.')}
            </p>
          </div>
          <button
            type="button"
            onClick={sendTestNotification}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-xs font-medium text-[#3D2E28] hover:bg-[#F7EFE7] transition-colors whitespace-nowrap"
          >
            {t('테스트 알림 보내기')}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          <div>
            <label
              htmlFor="daily-threshold-input"
              className="block text-xs font-medium text-[#6E5C54] mb-1.5"
            >
              {t('하루 울음 경고 기준 (회)')}
            </label>
            <input
              id="daily-threshold-input"
              type="number"
              min={1}
              max={100}
              value={dailyThreshold}
              onChange={(e) => setDailyThreshold(Number(e.target.value))}
              className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm font-mono-tabular text-[#3D2E28]"
            />
          </div>

          <div>
            <label
              htmlFor="anxiety-threshold-input"
              className="block text-xs font-medium text-[#6E5C54] mb-1.5"
            >
              {t('불안·불편 연속 감지 (24시간 기준)')}
            </label>
            <input
              id="anxiety-threshold-input"
              type="number"
              min={1}
              max={50}
              value={anxietyBurstThreshold}
              onChange={(e) => setAnxietyBurstThreshold(Number(e.target.value))}
              className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm font-mono-tabular text-[#3D2E28]"
            />
          </div>

          <div>
            <label
              htmlFor="night-start-select"
              className="block text-xs font-medium text-[#6E5C54] mb-1.5"
            >
              {t('야간 알림 시작 시각')}
            </label>
            <select
              id="night-start-select"
              value={nightStartHour}
              onChange={(e) => setNightStartHour(Number(e.target.value))}
              className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm font-mono-tabular text-[#3D2E28]"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, '0')}:00
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="night-end-select"
              className="block text-xs font-medium text-[#6E5C54] mb-1.5"
            >
              {t('야간 알림 종료 시각')}
            </label>
            <select
              id="night-end-select"
              value={nightEndHour}
              onChange={(e) => setNightEndHour(Number(e.target.value))}
              className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm font-mono-tabular text-[#3D2E28]"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, '0')}:00
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-6 pt-2">
          <label className="inline-flex items-center gap-2.5 text-sm text-[#3D2E28] cursor-pointer">
            <input
              type="checkbox"
              checked={nightAlertEnabled}
              onChange={(e) => setNightAlertEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#D97757] rounded"
            />
            {t('야간 집중 울음소리 강조 및 알림 켜기')}
          </label>

          <label className="inline-flex items-center gap-2.5 text-sm text-[#3D2E28] cursor-pointer">
            <input
              type="checkbox"
              checked={browserNotifyEnabled}
              onChange={(e) => void handleToggleBrowserNotify(e.target.checked)}
              className="w-4 h-4 accent-[#D97757] rounded"
            />
            {t('브라우저 푸시 알림 받기')}
          </label>
        </div>

        {notifyStatusMsg && (
          <p className="text-xs text-[#6E5C54]">{notifyStatusMsg}</p>
        )}

        <div className="pt-4 border-t border-[#EADFD4] flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-sm font-medium transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {saving ? t('저장 중...') : isSignedIn ? t('알림 설정 저장하기') : t('로그인 후 설정 저장')}
          </button>

          {savedToast && (
            <span className="inline-flex items-center gap-1.5 text-sm text-[#254C33] font-medium">
              <Check className="w-4 h-4" />
              {t('설정이 저장되었습니다')}
            </span>
          )}
        </div>
      </form>
    </div>
  );
};
