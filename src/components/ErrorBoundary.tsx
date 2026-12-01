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
  declare state: ErrorBoundaryState;
  declare props: Readonly<{ children: React.ReactNode }>;

  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Ocorreu um erro inesperado.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Application ErrorBoundary:', error, info);
  }

  private getFriendlyMessage(raw: string): string {
    if (raw.includes('Quota exceeded')) {
      return 'O limite diário gratuito do banco de dados foi atingido. Tente novamente amanhã.';
    }
    if (raw.includes('Missing or insufficient permissions')) {
      return 'Permissão insuficiente para acessar os dados sincronizados. Entre novamente com sua conta Google.';
    }
    return 'Não foi possível concluir uma operação de sincronização.';
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-amber-50/40">
          <div className="bg-white rounded-3xl border border-neutral-200 shadow-xl p-8 max-w-md w-full text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <AlertTriangle size={28} />
            </div>
            <h1 className="text-xl font-bold text-neutral-900">
              Algo deu errado na sincronização
            </h1>
            <p className="text-sm text-neutral-600">
              {this.getFriendlyMessage(this.state.errorMessage)}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-3 bg-neutral-900 hover:bg-neutral-800 text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2 transition-all"
            >
              <RotateCcw size={16} /> Recarregar Aplicativo
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
