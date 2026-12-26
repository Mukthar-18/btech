import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('CampusVault ErrorBoundary caught:', error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="relative flex min-h-screen items-center justify-center overflow-x-clip p-6 text-[#F4F0E8]">
          <div className="fixed inset-0 z-0 pointer-events-none">
            <img
              src="/assets/optimized/campus-front.webp"
              alt=""
              aria-hidden="true"
              className="h-full w-full scale-105 object-cover blur-[5px]"
            />
            <div className="absolute inset-0 bg-[#0F1215]/60" />
          </div>
          <div className="glass-panel relative z-10 max-w-md rounded-2xl p-8 text-center">
            <h1 className="font-editorial text-2xl font-semibold text-[#F4F0E8]">
              Something went wrong
            </h1>
            <p className="mt-3 text-sm text-[#D6D2C9]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 rounded-lg bg-[#C9AA72] px-5 py-2.5 text-sm font-semibold text-[#171817] hover:bg-[#E0BC87] transition-colors"
            >
              Reload CSM Memory lane
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
