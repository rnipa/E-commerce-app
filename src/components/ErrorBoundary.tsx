import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI ErrorBoundary caught:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F7F9F8] p-6">
          <div className="max-w-lg w-full bg-white border border-[#DCE5E1] rounded-xl p-8">
            <h1 className="text-xl font-semibold text-[#13221D]">Something went wrong</h1>
            <p className="mt-2 text-sm text-[#4F635B] break-words">{this.state.message || 'An unexpected error occurred.'}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="mt-6 px-4 py-2 text-sm font-medium text-white bg-[#0B6B4F] rounded-lg hover:bg-[#08543E] transition-colors"
            >
              Try again
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
