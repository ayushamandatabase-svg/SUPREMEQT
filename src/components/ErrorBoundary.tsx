import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
  isQuota: boolean;
  isPermission: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
    isQuota: false,
    isPermission: false,
  };

  static getDerivedStateFromError(error: Error): State {
    const raw = error.message || 'An unexpected error occurred.';
    let readable = raw;
    let isQuota = raw.toLowerCase().includes('quota exceeded');
    let isPermission = raw.toLowerCase().includes('permission');

    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
      if (parsed && parsed.error) {
        readable = `${parsed.error}${parsed.path ? ` (${parsed.operationType || 'access'} on ${parsed.path})` : ''}`;
        if (parsed.error.toLowerCase().includes('quota')) isQuota = true;
        if (parsed.error.toLowerCase().includes('permission')) isPermission = true;
      }
    } catch {
      // keep raw message
    }

    return { hasError: true, message: readable, isQuota, isPermission };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App ErrorBoundary caught:', error, info);
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '', isQuota: false, isPermission: false });
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#FAF8F8] flex items-center justify-center p-5">
        <div className="max-w-md w-full bg-white border border-[#E5DFE0] rounded-2xl p-6 text-center shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-[#F8E8EC] text-[#6B1228] flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-[#1D1618] mb-2">
            {this.state.isQuota
              ? 'Database Quota Reached'
              : this.state.isPermission
                ? 'Access Permission Needed'
                : 'Something Went Wrong'}
          </h2>
          <p className="text-sm text-[#584E51] leading-relaxed mb-5 break-words">
            {this.state.isQuota
              ? 'Free daily Firestore usage quota has been reached. Quota resets daily at midnight Pacific.'
              : this.state.message}
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#6B1228] text-white text-sm font-semibold hover:bg-[#520D1F] transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Reload App
          </button>
        </div>
      </div>
    );
  }
}
