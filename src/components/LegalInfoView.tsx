import React from 'react';
import { ArrowLeft, ShieldCheck, FileText, Info } from 'lucide-react';
import type { AppTab } from '../types';
import { RichText, useI18n } from '../i18n';

interface LegalInfoViewProps {
  section: 'about' | 'privacy' | 'terms';
  onChangeSection: (tab: AppTab) => void;
}

export const LegalInfoView: React.FC<LegalInfoViewProps> = ({
  section,
  onChangeSection,
}) => {
  const { t } = useI18n();

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EADFD4]">
        <button
          type="button"
          onClick={() => onChangeSection('studio')}
          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-[#EADFD4] text-xs font-medium text-[#3D2E28] hover:bg-[#F7EFE7] inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {t('소리 분석 스튜디오로 돌아가기')}
        </button>

        <div className="flex flex-wrap gap-1.5 p-1 bg-[#F7EFE7] rounded-2xl border border-[#EADFD4]">
          <button
            type="button"
            onClick={() => onChangeSection('about')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
              section === 'about'
                ? 'bg-white text-[#3D2E28] border border-[#EADFD4]'
                : 'text-[#6E5C54] hover:text-[#3D2E28]'
            }`}
          >
            <Info className="w-3.5 h-3.5" />
            {t('서비스 소개')}
          </button>
          <button
            type="button"
            onClick={() => onChangeSection('privacy')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
              section === 'privacy'
                ? 'bg-white text-[#3D2E28] border border-[#EADFD4]'
                : 'text-[#6E5C54] hover:text-[#3D2E28]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {t('개인정보처리방침')}
          </button>
          <button
            type="button"
            onClick={() => onChangeSection('terms')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
              section === 'terms'
                ? 'bg-white text-[#3D2E28] border border-[#EADFD4]'
                : 'text-[#6E5C54] hover:text-[#3D2E28]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            {t('이용약관 · 면책고지')}
          </button>
        </div>
      </div>

      {section === 'privacy' && (
        <article className="bg-white border border-[#EADFD4] rounded-3xl p-6 sm:p-8 space-y-6 text-sm text-[#3D2E28] leading-relaxed">
          <header className="pb-4 border-b border-[#EADFD4]">
            <h1 className="text-2xl font-semibold">{t('개인정보처리방침')}</h1>
            <p className="text-xs text-[#6E5C54] mt-1.5">
              {t('야옹번역실은 이용자의 개인정보와 반려묘 데이터를 투명하고 안전하게 보호합니다.')}
            </p>
          </header>

          <section className="space-y-2">
            <h2 className="text-base font-semibold">{t('1. 수집·처리하는 정보 및 목적')}</h2>
            <p className="text-[#5C4B44]">
              {t('야옹번역실은 별도 로그인 없이도 실시간 소리 분석 및 울음소리 기준 데이터베이스 기능을 이용할 수 있습니다. 보호자가 Google 계정 로그인을 선택해 일지·다묘 프로필·커뮤니티 기능을 이용할 경우 다음 정보가 처리됩니다.')}
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-[#5C4B44]">
              <li>
                <strong>{t('계정 식별 정보:')}</strong>{' '}
                {t('Google 로그인 시 제공되는 이메일, 표시 이름, 사용자 고유 ID(UID)는 본인 확인 및 개인 일지·고양이 프로필 저장에 사용됩니다.')}
              </li>
              <li>
                <strong>{t('반려묘 프로필 및 감정 일지:')}</strong>{' '}
                {t('보호자가 직접 입력한 고양이 이름·나이·성격·울음 습관·메모와 분석 결과(원본 오디오 저장 선택 시 포함)는 기록 관리 및 장기 변화 비교를 위해 Cloud Firestore에 저장됩니다.')}
              </li>
              <li>
                <strong>{t('마이크 및 오디오 파일 접근:')}</strong>{' '}
                {t('이용자가 녹음 시작 또는 파일 업로드 버튼을 누른 경우에만 오디오 데이터를 읽어 16kHz 단위로 음향 특징(주파수·반복 횟수·음량 변화 등)을 계산하고 분석 요청을 처리합니다.')}
              </li>
            </ul>
          </section>

          <section className="space-y-2 p-5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4]">
            <h2 className="text-base font-semibold">{t('2. 제3자 광고 게재 및 쿠키(Cookie) 사용 안내')}</h2>
            <p className="text-[#5C4B44]">
              <RichText
                text={t('본 사이트는 서비스 운영을 위해 **Google AdSense** 광고를 게재할 수 있습니다.')}
                boldClassName="font-semibold"
              />
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-[#5C4B44]">
              <li>
                {t('Google을 포함한 제3자 공급업체는 쿠키를 사용하여 이용자의 본 웹사이트 또는 다른 웹사이트 이전 방문 기록을 바탕으로 광고를 게재할 수 있습니다.')}
              </li>
              <li>
                {t('Google의 광고 쿠키 사용으로 Google 및 파트너는 이용자의 본 사이트 및 인터넷상의 다른 사이트 방문 기록을 기반으로 적절한 맞춤형 광고를 제공할 수 있습니다.')}
              </li>
              <li>
                {t('이용자는 ')}
                <a
                  href="https://adssettings.google.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#D97757] underline"
                >
                  {t('Google 광고 설정(adssettings.google.com)')}
                </a>
                {t(' 을 방문해 맞춤형 광고를 사용 중지할 수 있으며, ')}
                <a
                  href="https://www.aboutads.info"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#D97757] underline"
                >
                  www.aboutads.info
                </a>
                {t(' 를 통해 제3자 공급업체의 맞춤형 광고 쿠키 사용을 거부할 수도 있습니다.')}
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold">{t('3. 보유 기간 및 이용자 권리')}</h2>
            <p className="text-[#5C4B44]">
              {t('이용자는 감정 일지, 고양이 프로필, 커뮤니티에 작성한 게시글을 서비스 화면 내에서 언제든지 직접 수정하거나 삭제할 수 있습니다. 삭제된 기록은 즉시 데이터베이스에서 제거됩니다.')}
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold">{t('4. 안전성 확보 조치 및 개정 안내')}</h2>
            <p className="text-[#5C4B44]">
              {t('개인 일지와 고양이 프로필은 인증된 소유자 본인만 열람·수정할 수 있도록 Firestore 보안 규칙으로 분리 보호되며, 모든 통신은 HTTPS 암호화 구간을 통해 전송됩니다. 관련 법령이나 서비스 변경에 따라 본 방침이 수정될 경우 공지 또는 본 페이지를 통해 안내합니다.')}
            </p>
          </section>
        </article>
      )}

      {section === 'terms' && (
        <article className="bg-white border border-[#EADFD4] rounded-3xl p-6 sm:p-8 space-y-6 text-sm text-[#3D2E28] leading-relaxed">
          <header className="pb-4 border-b border-[#EADFD4]">
            <h1 className="text-2xl font-semibold">{t('이용약관 및 수의학적 면책 고지')}</h1>
            <p className="text-xs text-[#6E5C54] mt-1.5">
              {t('안전하고 신뢰할 수 있는 반려묘 소통 서비스를 위한 이용 기준입니다.')}
            </p>
          </header>

          <section className="space-y-2 p-5 rounded-2xl bg-[#FCE8DB]/60 border border-[#F2C9B2]">
            <h2 className="text-base font-semibold text-[#3D2E28]">
              {t('1. 수의학적 · 의료적 면책 조항 (중요)')}
            </h2>
            <p className="text-[#5C3D2E]">
              <RichText
                text={t('야옹번역실이 제공하는 음향 수치, 감정 신호 추정, 상황 해석 및 보호자 조언은 고양이와의 일상적인 교감을 돕기 위한 **참고 정보**입니다. 고양이의 감정은 소리만으로 100% 확정할 수 없으며, 본 서비스의 결과는 **수의사의 전문적인 진료, 진단, 치료를 대체하지 않습니다.** 지속적인 이상 울음, 식욕·배변 변화, 통증 징후가 관찰되면 반드시 동물병원 전문의와 상담하시기 바랍니다.')}
                boldClassName="font-semibold"
              />
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold">{t('2. 분석 결과의 활용 및 한계')}</h2>
            <p className="text-[#5C4B44]">
              {t('주변 소음, 사람 말소리, TV 음향 등이 섞이거나 발성이 매우 짧은 경우 분석 정확도가 낮아질 수 있으며, 이 경우 서비스는 억지로 감정을 단정하지 않고 추가 확인 필요로 안내합니다.')}
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold">{t('3. 커뮤니티 이용 및 게시물 제한 기준')}</h2>
            <p className="text-[#5C4B44]">
              {t('커뮤니티에서는 모든 보호자가 안심하고 이용할 수 있도록 아래 행위를 엄격히 금지합니다.')}
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-[#5C4B44]">
              <li>{t('동물 학대, 방임, 위험한 행동을 조장하거나 불쾌감을 주는 콘텐츠 게시')}</li>
              <li>{t('타인에 대한 비방, 욕설, 차별·혐오 표현, 개인정보 무단 노출')}</li>
              <li>{t('상업적 스팸, 도배, 허위·과장 광고 또는 불법 링크 게시')}</li>
              <li>{t('타인의 저작권이나 초상권을 침해하는 음성·글 게시')}</li>
            </ul>
            <p className="text-[#5C4B44]">
              {t('정책에 위배되는 게시물은 커뮤니티 내 신고 접수 또는 운영 기준에 따라 예고 없이 삭제되거나 이용이 제한될 수 있습니다.')}
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold">{t('4. 지식재산권 및 서비스 변경')}</h2>
            <p className="text-[#5C4B44]">
              {t('서비스의 디자인, 음향 분석 인터페이스, 기준 데이터베이스 구성에 관한 권리는 야옹번역실에 있으며, 이용자가 직접 작성·녹음해 게시한 콘텐츠의 권리는 해당 이용자에게 있습니다. 서비스 품질 개선을 위해 기능 일부가 변경되거나 점검될 수 있습니다.')}
            </p>
          </section>
        </article>
      )}

      {section === 'about' && (
        <article className="bg-white border border-[#EADFD4] rounded-3xl p-6 sm:p-8 space-y-6 text-sm text-[#3D2E28] leading-relaxed">
          <header className="pb-4 border-b border-[#EADFD4]">
            <h1 className="text-2xl font-semibold">{t('야옹번역실 서비스 소개 및 운영 안내')}</h1>
            <p className="text-xs text-[#6E5C54] mt-1.5">
              {t('고양이 울음소리를 과장 없이 객관적 음향 데이터와 상황 맥락으로 풀어내는 반려묘 케어 스튜디오입니다.')}
            </p>
          </header>

          <section className="space-y-2">
            <h2 className="text-base font-semibold">{t('왜 음향 분석 기반의 종합 통역인가요?')}</h2>
            <p className="text-[#5C4B44]">
              <RichText
                text={t('단순히 고양이 소리를 인간 언어 한 줄로 번역해 주는 방식은 근거 없는 말을 지어낼 위험이 큽니다. 야옹번역실은 **고양이 소리 → 실측 음향 분석 → 감정 신호 추정 → 상황 해석 → 보호자 조언**의 단계를 거쳐 실제로 측정된 소리 특징(길이, 반복 횟수, 울음 간격, 주파수·음량 변화)과 보호자가 추가로 확인해야 할 사항을 투명하게 구분해 안내합니다.')}
                boldClassName="font-semibold"
              />
            </p>
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-1.5">
              <h3 className="font-semibold text-[#3D2E28]">{t('사람 말소리·소음 구분')}</h3>
              <p className="text-xs text-[#5C4B44]">
                {t('사람의 언어를 인식하는 일반 STT 모델을 번역 엔진으로 쓰지 않으며, 배경 대화나 TV 소음이 우세할 때는 고양이 울음이 불명확하다고 솔직하게 표시합니다.')}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4] space-y-1.5">
              <h3 className="font-semibold text-[#3D2E28]">{t('다묘 프로필 · 장기 변화 비교')}</h3>
              <p className="text-xs text-[#5C4B44]">
                {t('고양이마다 다른 성격과 울음 습관을 등록하고, 일지에 저장된 기록을 바탕으로 평소 울음소리와 최근 변화 추이를 한눈에 비교합니다.')}
              </p>
            </div>
          </section>

          <section className="space-y-2 p-5 rounded-2xl bg-[#FDF9F5] border border-[#EADFD4]">
            <h2 className="text-base font-semibold">{t('콘텐츠 신고 및 운영 문의')}</h2>
            <p className="text-[#5C4B44]">
              {t('커뮤니티에서 부적절한 게시물을 발견하신 경우 각 게시글 우측의 ')}
              <strong>{t('신고')}</strong>
              {t(' 버튼을 통해 즉시 사유를 접수할 수 있습니다. 개인정보 처리 및 서비스 이용 관련 문의는 ')}
              <button
                type="button"
                onClick={() => onChangeSection('privacy')}
                className="text-[#D97757] underline font-medium"
              >
                {t('개인정보처리방침')}
              </button>
              {t(' 및 ')}
              <button
                type="button"
                onClick={() => onChangeSection('terms')}
                className="text-[#D97757] underline font-medium"
              >
                {t('이용약관')}
              </button>
              {t(' 을 참고해 주세요.')}
            </p>
            <p className="text-xs text-[#6E5C54] pt-2">
              {t('기준 울음소리 음원 출처: Wikimedia Commons (Public Domain, CC0, CC BY 2.0, CC BY-SA 3.0 / 4.0 — Felis silvestris catus meows, Siamese Cat 01, Gurren einer Katze, Cat making noises at the birds outside by Ali T 등).')}
            </p>
          </section>
        </article>
      )}
    </div>
  );
};
