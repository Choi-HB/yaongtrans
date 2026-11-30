import React from 'react';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || '예기치 않은 오류가 발생했습니다.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage = '화면을 불러오는 중 문제가 발생했습니다.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          friendlyMessage = `데이터 동기화 중 권한 또는 연결 문제가 발생했습니다 (${parsed.operationType || 'read'}).`;
        }
      } catch {
        friendlyMessage = this.state.message;
      }

      return (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#EADFD4] rounded-3xl p-8 text-center">
            <h2 className="text-lg font-semibold text-[#3D2E28] mb-2">
              잠시 연결을 확인해 주세요
            </h2>
            <p className="text-sm text-[#6E5C54] mb-6 leading-relaxed">
              {friendlyMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl bg-[#D97757] text-white text-sm font-medium hover:bg-[#C86446] transition-colors whitespace-nowrap"
            >
              새로고침
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
