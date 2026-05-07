import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false
  };

  public static getDerivedStateFromError(_: Error): State {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return this.props.fallback || (
        <div className="p-8 bg-red-900/20 border border-red-500/50 rounded-xl text-red-400 m-8 flex flex-col items-center justify-center text-center">
          <h2 className="text-xl font-bold mb-2">Analytics View Error</h2>
          <p className="text-sm">Something went wrong while rendering the dashboard. This is usually caused by missing mission data.</p>
          <button 
            onClick={() => window.location.reload()}
            className="mt-4 px-4 py-2 bg-red-600 text-white rounded hover:bg-red-500 transition-colors font-bold"
          >
            Reload Application
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
