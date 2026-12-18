import React from 'react';
import { BookOpen, Stethoscope, Mic, Play, HelpCircle, Volume2 } from 'lucide-react';
import { CAT_VOCAL_DATABASE } from '../data/catVocalDatabase';
import type { VocalPattern } from '../types';
import { RichText, useI18n } from '../i18n';

interface CatCareGuideViewProps {
  onGoToStudio: () => void;
  onTestPattern?: (pattern: VocalPattern) => void;
}

const RECORDING_STEPS: { title: string; body: string }[] = [
  {
    title: '조용한 환경 만들기',
    body: 'TV·청소기·선풍기 같은 배경 소음을 줄이고, 고양이와 30–50cm 거리를 유지해 주세요.',
  },
  {
    title: '1~5초 짧게 녹음하기',
    body: '한 번의 울음이나 이어지는 2~3회 반복까지 담으면 분석에 충분합니다. 화면의 녹음 버튼을 누르고 소리를 들려주세요.',
  },
  {
    title: '현재 상황을 함께 고르기',
    body: '식사 전, 놀이 중, 외출 후, 새벽 등 지금 상황을 선택하면 해석 결과에 함께 반영됩니다.',
  },
  {
    title: '같은 고양이 기록을 쌓기',
    body: '고양이 프로필을 등록하고 감정 일지에 4건 이상 기록하면 평소 울음과 달라진 점을 비교해 보여 드립니다.',
  },
];

const VET_SIGNS: string[] = [
  '화장실 주변에서 반복적으로 크게 울거나, 소변·대변을 보는 데 어려움을 보일 때',
  '24시간 이상 소변을 보지 못할 때 (특히 수컷 고양이는 즉시 수의사 상담이 필요합니다)',
  '식욕이 갑자기 줄거나 구토·설사가 2일 이상 이어질 때',
  '입을 벌리고 숨을 쉬거나 호흡이 평소보다 빠를 때',
  '특정 부위를 만지면 날카롭게 울거나 움직임을 피할 때',
  '노령묘가 밤에 방향을 잃은 듯 반복적으로 하울링하거나 갑자기 활동량이 줄었을 때',
];

const FAQ_ITEMS: { q: string; a: string }[] = [
  {
    q: '고양이 울음소리를 사람 말로 번역하는 건가요?',
    a: '야옹번역실은 소리를 단어나 문장으로 확정해 번역하지 않습니다. 녹음 파일에서 주 주파수, 길이, 반복 횟수, 음량·음높이 변화를 직접 측정한 뒤 8가지 기준 발성 패턴과 비교하고, 감정 신호 추정과 보호자 조언을 함께 안내합니다.',
  },
  {
    q: '무료로 사용할 수 있나요?',
    a: '네. 실시간 녹음·음성 파일 분석과 울음 DB, 샘플 음원 듣기는 로그인 없이 무료로 이용할 수 있습니다. Google 계정으로 로그인하면 감정 일지·다묘 프로필·빈도 알림·커뮤니티 기능을 추가로 사용할 수 있습니다.',
  },
  {
    q: '녹음 파일은 어디에 저장되나요?',
    a: '녹음 파일은 분석을 위해 서버로 전송되며, 감정 일지에 저장을 선택한 경우에만 브라우저에서 오디오를 변환해 개인 기록(Cloud Firestore)에 보관합니다. 일지 기록은 언제든지 직접 삭제할 수 있습니다.',
  },
  {
    q: '고양이마다 울음소리가 다른데 어떻게 비교하나요?',
    a: '고양이 프로필을 등록하고 감정 일지에 기록을 4건 이상 쌓으면, 같은 고양이의 평소 평균 주파수와 길이를 기준으로 최근 울음의 변화를 비교해 보여 드립니다.',
  },
  {
    q: '사람 목소리나 TV 소리가 섞이면 어떻게 되나요?',
    a: '사람 말소리를 번역하는 일반 음성인식(STT)을 사용하지 않으며, 배경 소음이 크거나 고양이 울음 특징이 뚜렷하지 않으면 억지로 감정을 단정하지 않고 "추가 확인 필요"로 안내합니다.',
  },
  {
    q: '어떤 상황에서 분석 정확도가 높아지나요?',
    a: 'TV나 가전제품 소음이 적은 환경에서 고양이와 30–50cm 거리를 두고 1–5초간 녹음하면 정확도가 높아집니다. 현재 상황 태그(식사 전, 놀이 중, 외출 후 등)를 함께 선택하면 상황 해석에 반영됩니다.',
  },
  {
    q: '분석 결과로 질병을 진단받을 수 있나요?',
    a: '아니요. 분석 결과는 일상적인 소통을 돕기 위한 참고 정보이며 수의학적 진단을 대체하지 않습니다. 지속적인 이상 울음이나 식욕·배변·호흡 변화가 동반되면 수의사와 상담하세요.',
  },
  {
    q: '어떤 기기와 브라우저에서 사용할 수 있나요?',
    a: '마이크와 최신 브라우저(Chrome, Edge, Safari, Firefox 등)가 있는 스마트폰과 컴퓨터에서 사용할 수 있습니다. 마이크 권한이 없다면 음성 파일 업로드나 샘플 음원 분석을 이용해 주세요.',
  },
];

export const CatCareGuideView: React.FC<CatCareGuideViewProps> = ({
  onGoToStudio,
  onTestPattern,
}) => {
  const { t } = useI18n();

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b border-[#EADFD4]">
        <h1 className="text-2xl sm:text-3xl font-semibold text-[#3D2E28]">
          {t('고양이 울음소리 가이드')}
        </h1>
        <p className="text-sm text-[#6E5C54] mt-1.5 max-w-3xl leading-relaxed">
          {t('고양이의 8가지 대표 울음소리, 정확도 높은 녹음 방법, 병원에 가야 하는 신호, 자주 묻는 질문을 한곳에 정리했습니다.')}
        </p>
      </div>

      {/* Section 1: 8 vocal patterns */}
      <section className="bg-white border border-[#EADFD4] rounded-3xl p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-3">
          <BookOpen className="w-5 h-5 text-[#D97757] mt-1 shrink-0" />
          <div>
            <h2 className="text-lg font-semibold text-[#3D2E28]">
              {t('8가지 대표 울음소리 한눈에 보기')}
            </h2>
            <p className="text-sm text-[#6E5C54] mt-1 leading-relaxed">
              {t('야옹번역실이 기준으로 삼는 8가지 반려묘 발성 패턴입니다. 주파수 범위와 길이, 주요 의미와 기본 대처법을 확인해 보세요.')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {CAT_VOCAL_DATABASE.map((pattern) => {
            const style = pattern.pastelBg;
            return (
              <article
                key={pattern.id}
                className="rounded-2xl border border-[#EADFD4] overflow-hidden flex flex-col"
              >
                <div className="p-4 space-y-1.5" style={{ backgroundColor: style }}>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E5C54]">
                    <span className="font-medium">{t(pattern.emotionLabel)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      {pattern.freqRangeHz[0]}–{pattern.freqRangeHz[1]} Hz
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      {t('{min}–{max}초', {
                        min: pattern.typicalDurationSec[0],
                        max: pattern.typicalDurationSec[1],
                      })}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-[#3D2E28]">{t(pattern.name)}</h3>
                  <p className="text-xs text-[#6E5C54]">{t(pattern.cadence)}</p>
                </div>
                <div className="p-4 space-y-3 flex-1 flex flex-col justify-between bg-white">
                  <div className="space-y-2">
                    <p className="text-sm text-[#3D2E28] leading-relaxed">{t(pattern.meaning)}</p>
                    <p className="text-xs text-[#6E5C54] leading-relaxed">
                      <span className="font-medium text-[#3D2E28]">{t('기본 대처: ')}</span>
                      {t(pattern.defaultGuide[0])}
                    </p>
                    <p className="text-xs text-[#6E5C54] leading-relaxed">
                      <span className="font-medium text-[#632222]">{t('주의할 점: ')}</span>
                      {t(pattern.avoidTip)}
                    </p>
                  </div>
                  {onTestPattern && (
                    <button
                      type="button"
                      onClick={() => onTestPattern(pattern)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#FDF9F5] border border-[#EADFD4] text-xs font-medium text-[#3D2E28] hover:bg-[#F7EFE7] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap self-start"
                    >
                      <Play className="w-3.5 h-3.5 text-[#D97757]" />
                      {t('이 소리로 분석 테스트')}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Section 2: Recording how-to */}
      <section className="bg-white border border-[#EADFD4] rounded-3xl p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-3">
          <Mic className="w-5 h-5 text-[#D97757] mt-1 shrink-0" />
          <div>
            <h2 className="text-lg font-semibold text-[#3D2E28]">
              {t('정확도 높은 녹음 방법 4단계')}
            </h2>
            <p className="text-sm text-[#6E5C54] mt-1 leading-relaxed">
              {t('같은 고양이의 울음도 녹음 환경에 따라 분석 결과가 달라질 수 있습니다. 아래 순서대로 녹음해 보세요.')}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {RECORDING_STEPS.map((step, idx) => (
            <div
              key={step.title}
              className="p-5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-2"
            >
              <span className="font-mono-tabular text-xs font-semibold text-[#D97757]">
                0{idx + 1}.
              </span>
              <h3 className="text-sm font-semibold text-[#3D2E28]">{t(step.title)}</h3>
              <p className="text-xs text-[#6E5C54] leading-relaxed">{t(step.body)}</p>
            </div>
          ))}
        </div>
        <div className="p-4 rounded-2xl bg-[#FCE8DB]/55 border border-[#F2C9B2] text-xs sm:text-sm text-[#5C3D2E] leading-relaxed">
          <RichText
            text={t('**고양이가 자거나 숨어서 녹음이 어렵다면:** 울음 DB의 8가지 샘플 음원으로 분석 흐름을 먼저 체험해 볼 수 있습니다. 샘플 음원은 각 발성 유형의 기준 예시로, 실제 우리 고양이의 소리는 직접 녹음해 주세요.')}
            boldClassName="font-semibold text-[#3D2E28]"
          />
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onGoToStudio}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#D97757] hover:bg-[#C86446] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Volume2 className="w-4 h-4" />
            {t('소리 분석 스튜디오에서 바로 녹음하기')}
          </button>
        </div>
      </section>

      {/* Section 3: Vet signs */}
      <section className="bg-white border border-[#EADFD4] rounded-3xl p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-3">
          <Stethoscope className="w-5 h-5 text-[#C25454] mt-1 shrink-0" />
          <div>
            <h2 className="text-lg font-semibold text-[#3D2E28]">
              {t('이런 울음소리는 수의사와 상담하세요')}
            </h2>
            <p className="text-sm text-[#6E5C54] mt-1 leading-relaxed">
              {t('아래 신호는 일상적인 해석만으로 넘기기 어려운 경우입니다. 하나라도 해당된다면 지체 없이 동물병원에 문의하시기 바랍니다.')}
            </p>
          </div>
        </div>
        <ul className="space-y-2">
          {VET_SIGNS.map((sign, idx) => (
            <li
              key={idx}
              className="p-3.5 rounded-2xl bg-[#F9E2E2]/50 border border-[#EAC0C0] text-sm text-[#3D2E28] flex items-start gap-2.5"
            >
              <span className="font-mono-tabular text-xs font-semibold text-[#C25454] mt-0.5 shrink-0">
                {idx + 1}.
              </span>
              <span className="leading-relaxed">{t(sign)}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-[#8B766C] leading-relaxed">
          {t('이 안내는 일반적인 참고 정보이며 수의학적 진단을 대체하지 않습니다.')}
        </p>
      </section>

      {/* Section 4: FAQ */}
      <section className="bg-white border border-[#EADFD4] rounded-3xl p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-3">
          <HelpCircle className="w-5 h-5 text-[#D97757] mt-1 shrink-0" />
          <div>
            <h2 className="text-lg font-semibold text-[#3D2E28]">
              {t('자주 묻는 질문 (FAQ)')}
            </h2>
            <p className="text-sm text-[#6E5C54] mt-1">
              {t('야옹번역실을 사용하기 전에 많이 묻는 질문을 모았습니다.')}
            </p>
          </div>
        </div>
        <div className="space-y-3">
          {FAQ_ITEMS.map((item, idx) => (
            <details
              key={idx}
              className="p-4 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] group"
            >
              <summary className="text-sm font-semibold text-[#3D2E28] cursor-pointer">
                {t('Q. {question}', { question: t(item.q) })}
              </summary>
              <p className="text-xs sm:text-sm text-[#6E5C54] leading-relaxed mt-2">
                {t(item.a)}
              </p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
};
