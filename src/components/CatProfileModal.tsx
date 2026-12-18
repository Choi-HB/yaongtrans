import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Check, X } from 'lucide-react';
import type { CatProfile, SoundLogItem } from '../types';
import { useI18n } from '../i18n';

interface CatProfileModalProps {
  open: boolean;
  cats: CatProfile[];
  selectedCatId: string | null;
  logs: SoundLogItem[];
  onClose: () => void;
  onSelectCat: (catId: string) => void;
  onCreateCat: (
    data: Omit<CatProfile, 'id' | 'userId' | 'createdAtMs'>
  ) => Promise<string | undefined>;
  onUpdateCat: (
    catId: string,
    data: Omit<CatProfile, 'id' | 'userId' | 'createdAtMs'>
  ) => Promise<void>;
  onDeleteCat: (catId: string) => Promise<void>;
}

const PERSONALITY_PRESETS = ['활발함', '애교 많음', '호기심 많음', '조용하고 신중함', '예민한 편'];
const VOCAL_HABIT_PRESETS = ['자주 울음', '식사 시간에만 울음', '대답을 잘함', '조용한 편', '밤에 자주 울음'];

export const CatProfileModal: React.FC<CatProfileModalProps> = ({
  open,
  cats,
  selectedCatId,
  logs,
  onClose,
  onSelectCat,
  onCreateCat,
  onUpdateCat,
  onDeleteCat,
}) => {
  const { t } = useI18n();
  const [editingCatId, setEditingCatId] = useState<string | 'new'>('new');
  const [name, setName] = useState('');
  const [ageYears, setAgeYears] = useState(3);
  const [gender, setGender] = useState<'male' | 'female' | 'unknown'>('unknown');
  const [personality, setPersonality] = useState(() => t('활발함'));
  const [vocalHabit, setVocalHabit] = useState(() => t('자주 울음'));
  const [healthNotes, setHealthNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const target = cats.find((c) => c.id === selectedCatId) || cats[0];
    if (target) {
      loadCatIntoForm(target);
    } else {
      resetToNew();
    }
  }, [open, cats, selectedCatId]);

  function loadCatIntoForm(cat: CatProfile) {
    setEditingCatId(cat.id);
    setName(cat.name);
    setAgeYears(cat.ageYears);
    setGender(cat.gender);
    setPersonality(cat.personality || '');
    setVocalHabit(cat.vocalHabit || '');
    setHealthNotes(cat.healthNotes || '');
  }

  function resetToNew() {
    setEditingCatId('new');
    setName('');
    setAgeYears(2);
    setGender('unknown');
    setPersonality(t('활발함'));
    setVocalHabit(t('자주 울음'));
    setHealthNotes('');
  }

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedName = name.trim().slice(0, 40);
    if (!trimmedName) return;

    const payload: Omit<CatProfile, 'id' | 'userId' | 'createdAtMs'> = {
      name: trimmedName,
      ageYears: Math.min(35, Math.max(0, Math.round(Number(ageYears) || 0))),
      gender,
      personality: personality.trim().slice(0, 60),
      vocalHabit: vocalHabit.trim().slice(0, 60),
      healthNotes: healthNotes.trim().slice(0, 200),
    };

    setSaving(true);
    try {
      if (editingCatId === 'new') {
        const createdId = await onCreateCat(payload);
        if (createdId) {
          onSelectCat(createdId);
          setEditingCatId(createdId);
        }
      } else {
        await onUpdateCat(editingCatId, payload);
        onSelectCat(editingCatId);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cat-profile-modal-title"
      className="fixed inset-0 z-50 bg-[#2C1F1A]/40 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white border border-[#EADFD4] rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#EADFD4]">
          <div>
            <h2 id="cat-profile-modal-title" className="text-lg font-semibold text-[#3D2E28]">
              {t('우리 집 고양이 프로필 관리')}
            </h2>
            <p className="text-xs text-[#6E5C54] mt-1">
              {t('고양이 여러 마리를 등록하고, 각 고양이의 성격·울음 습관과 누적 분석 기록을 비교 기준으로 활용하세요.')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('닫기')}
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#6E5C54] hover:bg-[#FDF9F5]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Registered Cat Selector Strip */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6E5C54]">{t('등록된 고양이 ({count})', { count: cats.length })}</span>
            <button
              type="button"
              onClick={resetToNew}
              className="text-xs font-medium text-[#D97757] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />{t('새 고양이 등록')}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {cats.map((cat) => {
              const isSelected = editingCatId === cat.id;
              const isActive = selectedCatId === cat.id;
              const catLogCount = logs.filter(
                (l) => l.catId === cat.id || (!l.catId && l.catName === cat.name)
              ).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    loadCatIntoForm(cat);
                    onSelectCat(cat.id);
                  }}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors flex items-center gap-2 whitespace-nowrap ${
                    isSelected
                      ? 'bg-[#FCE8DB] border-[#D97757] text-[#3D2E28]'
                      : 'bg-[#FDF9F5] border-[#EADFD4] text-[#6E5C54] hover:text-[#3D2E28]'
                  }`}
                >
                  {isActive && <Check className="w-3.5 h-3.5 text-[#D97757]" />}
                  <span>{cat.name}</span>
                  <span className="font-mono-tabular text-[11px] opacity-75">
                    {t('{count}건', { count: catLogCount })}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Cat Form */}
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="cat-prof-name" className="block text-xs font-medium text-[#6E5C54] mb-1">
                {t('이름')}
              </label>
              <input
                id="cat-prof-name"
                type="text"
                required
                maxLength={40}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('예: 야옹이, 모찌')}
                className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm text-[#3D2E28]"
              />
            </div>

            <div>
              <label htmlFor="cat-prof-age" className="block text-xs font-medium text-[#6E5C54] mb-1">
                {t('나이 (살)')}
              </label>
              <input
                id="cat-prof-age"
                type="number"
                min={0}
                max={35}
                value={ageYears}
                onChange={(e) => setAgeYears(Number(e.target.value))}
                className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm font-mono-tabular text-[#3D2E28]"
              />
            </div>

            <div>
              <label htmlFor="cat-prof-gender" className="block text-xs font-medium text-[#6E5C54] mb-1">
                {t('성별')}
              </label>
              <select
                id="cat-prof-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as 'male' | 'female' | 'unknown')}
                className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm text-[#3D2E28]"
              >
                <option value="unknown">{t('선택 안 함')}</option>
                <option value="female">{t('여아 (암컷)')}</option>
                <option value="male">{t('남아 (수컷)')}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cat-prof-personality" className="block text-xs font-medium text-[#6E5C54] mb-1">
                {t('평소 성격')}
              </label>
              <input
                id="cat-prof-personality"
                type="text"
                maxLength={60}
                value={t(personality)}
                onChange={(e) => setPersonality(e.target.value)}
                placeholder={t('예: 활발함, 낯을 가림')}
                list="personality-presets"
                className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm text-[#3D2E28]"
              />
              <datalist id="personality-presets">
                {PERSONALITY_PRESETS.map((p) => (
                  <option key={p} value={t(p)} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="cat-prof-habit" className="block text-xs font-medium text-[#6E5C54] mb-1">
                {t('평소 울음 습관')}
              </label>
              <input
                id="cat-prof-habit"
                type="text"
                maxLength={60}
                value={t(vocalHabit)}
                onChange={(e) => setVocalHabit(e.target.value)}
                placeholder={t('예: 자주 울음, 조용한 편')}
                list="vocal-habit-presets"
                className="w-full h-11 px-3.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm text-[#3D2E28]"
              />
              <datalist id="vocal-habit-presets">
                {VOCAL_HABIT_PRESETS.map((h) => (
                  <option key={h} value={t(h)} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label htmlFor="cat-prof-health" className="block text-xs font-medium text-[#6E5C54] mb-1">
              {t('건강 및 행동 특성 (선택 입력)')}
            </label>
            <textarea
              id="cat-prof-health"
              rows={2}
              maxLength={200}
              value={healthNotes}
              onChange={(e) => setHealthNotes(e.target.value)}
              placeholder={t('예: 문 앞이나 밥그릇 근처에서 유독 자주 울고, 낯선 소리에 민감해요.')}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-sm text-[#3D2E28]"
            />
          </div>

          <p className="text-xs text-[#8B766C] leading-relaxed">
            {t('안내: 개별 고양이 비교는 보호자님이 일지에 누적 저장한 녹음 기록을 바탕으로 이루어지며, 충분한 기록이 쌓일수록 평소 울음 패턴과의 차이를 더 잘 파악할 수 있습니다.')}
          </p>

          <div className="pt-3 border-t border-[#EADFD4] flex flex-wrap items-center justify-between gap-3">
            {editingCatId !== 'new' && cats.length > 1 ? (
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await onDeleteCat(editingCatId);
                    resetToNew();
                  } finally {
                    setSaving(false);
                  }
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-medium text-[#C25454] hover:bg-[#F9E2E2]/60 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t('이 프로필 삭제')}
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-xs font-medium text-[#6E5C54] hover:text-[#3D2E28] whitespace-nowrap"
              >
                {t('닫기')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-sm font-medium transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {saving
                  ? t('저장 중...')
                  : editingCatId === 'new'
                    ? t('고양이 등록하기')
                    : t('프로필 저장하기')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
