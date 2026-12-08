import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = error.message || 'เกิดข้อผิดพลาดที่ไม่คาดคิด';
    try {
      const parsed = JSON.parse(message);
      if (parsed && parsed.error) {
        message = `ข้อผิดพลาดการเข้าถึงข้อมูล (${parsed.operationType || 'operation'}): ${parsed.error}`;
      }
    } catch {
      // Keep plain error message
    }
    return { hasError: true, errorMessage: message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh bg-white dark:bg-neutral-950 flex items-center justify-center p-6">
          <div className="max-w-lg w-full border border-neutral-200 dark:border-neutral-800 rounded-xl p-8 bg-white dark:bg-neutral-900">
            <div className="w-12 h-12 rounded-lg bg-[#FFCC00] text-black flex items-center justify-center mb-5">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-semibold text-black dark:text-white mb-2">
              ไม่สามารถดำเนินการได้ชั่วคราว
            </h1>
            <p className="text-sm text-[#696969] dark:text-neutral-400 mb-6 leading-relaxed break-words">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-black dark:bg-[#FFCC00] text-white dark:text-black text-sm font-medium rounded-lg hover:bg-neutral-800 dark:hover:bg-[#F0C000] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              โหลดหน้าจอใหม่อีกครั้ง
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
