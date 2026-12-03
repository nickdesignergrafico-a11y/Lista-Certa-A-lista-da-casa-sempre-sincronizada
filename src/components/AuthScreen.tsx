import React, { useState } from 'react';
import { motion } from 'motion/react';
import type { User } from 'firebase/auth';
import {
  ShoppingCart,
  Mail,
  Lock,
  User as UserIcon,
  Eye,
  EyeOff,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  ArrowLeft,
  RefreshCw,
  LogOut,
} from 'lucide-react';
import {
  signInWithEmail,
  signUpWithEmail,
  signInWithGoogle,
  resetPassword,
  resendVerificationEmail,
  reloadCurrentUser,
  signOutUser,
} from '../firebase';

interface AuthScreenProps {
  unverifiedUser?: User | null;
  onVerificationConfirmed?: () => void;
  externalError?: string | null;
  onClearExternalError?: () => void;
}

type AuthMode = 'login' | 'register' | 'forgot';

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Este e-mail já possui cadastro. Use a aba Entrar para acessar sua conta.';
    case 'auth/invalid-email':
      return 'O e-mail informado não é válido.';
    case 'auth/weak-password':
      return 'A senha deve ter pelo menos 6 caracteres.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-mail ou senha incorretos.';
    case 'auth/user-disabled':
      return 'Esta conta foi desativada.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.';
    case 'auth/operation-not-allowed':
      return 'O login por E-mail/Senha ainda não foi ativado no Firebase Console (Authentication > Sign-in method). Você já pode entrar com sua conta Google abaixo.';
    case 'auth/popup-blocked':
      return 'O navegador bloqueou a janela do Google. Permita pop-ups e tente novamente.';
    case 'auth/unauthorized-domain':
      return 'Este domínio precisa ser autorizado no Firebase Console (Authentication > Configurações > Domínios autorizados).';
    case 'auth/network-request-failed':
      return 'Sem conexão com a internet. Verifique sua rede e tente novamente.';
    default:
      return 'Não foi possível concluir a autenticação. Tente novamente.';
  }
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  unverifiedUser,
  onVerificationConfirmed,
  externalError,
  onClearExternalError,
}) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isCheckingVerify, setIsCheckingVerify] = useState(false);
  const [isResending, setIsResending] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const activeError = error || externalError || null;

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setInfoMessage(null);
    onClearExternalError?.();
  };

  const handleGoogleAuth = async () => {
    setIsGoogleLoading(true);
    setError(null);
    setInfoMessage(null);
    onClearExternalError?.();
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setError(mapFirebaseAuthError(err));
      }
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    onClearExternalError?.();

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Informe seu e-mail.');
      return;
    }

    if (mode === 'forgot') {
      setIsSubmitting(true);
      try {
        await resetPassword(trimmedEmail);
        setInfoMessage('Enviamos um link para redefinir sua senha. Verifique sua caixa de entrada e spam.');
      } catch (err) {
        setError(mapFirebaseAuthError(err));
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (password.length < 6) {
      setError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }

    if (mode === 'register') {
      if (!name.trim()) {
        setError('Informe seu nome para identificar sua conta.');
        return;
      }
      if (password !== confirmPassword) {
        setError('As senhas digitadas não coincidem.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      if (mode === 'register') {
        await signUpWithEmail(name, trimmedEmail, password);
        setInfoMessage('Conta criada! Enviamos um link de confirmação para o seu e-mail.');
      } else {
        await signInWithEmail(trimmedEmail, password);
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCheckVerification = async () => {
    setIsCheckingVerify(true);
    setError(null);
    setInfoMessage(null);
    try {
      const updated = await reloadCurrentUser();
      if (updated?.emailVerified) {
        onVerificationConfirmed?.();
      } else {
        setError('Seu e-mail ainda não foi confirmado. Clique no link enviado para a sua caixa de entrada (ou spam) e tente novamente.');
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setIsCheckingVerify(false);
    }
  };

  const handleResendVerification = async () => {
    setIsResending(true);
    setError(null);
    setInfoMessage(null);
    try {
      await resendVerificationEmail();
      setInfoMessage('Novo e-mail de confirmação enviado. Verifique sua caixa de entrada e spam.');
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setIsResending(false);
    }
  };

  if (unverifiedUser) {
    return (
      <div className="min-h-screen relative text-neutral-900 font-sans flex items-center justify-center p-4">
        <div className="fixed inset-0 z-0 pointer-events-none">
          <img
            src="/assets/aistudio/790432af-dcca-4bcf-b62a-dc73a80b54f9_ce80c479.png"
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-white/80 via-white/70 to-amber-50/80 backdrop-blur-[3px]" />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative z-10 w-full max-w-md bg-white rounded-3xl border border-neutral-200/80 shadow-xl p-6 sm:p-8 space-y-5"
        >
          <div className="text-center space-y-2">
            <div className="w-14 h-14 bg-orange-100 text-orange-600 rounded-2xl flex items-center justify-center mx-auto">
              <Mail size={28} />
            </div>
            <h1 className="text-2xl font-bold text-neutral-900">Confirme seu e-mail</h1>
            <p className="text-sm text-neutral-600 leading-relaxed">
              Para manter sua lista individual protegida, confirme o endereço{' '}
              <span className="font-semibold text-neutral-900 break-all">{unverifiedUser.email}</span>{' '}
              pelo link que enviamos antes de acessar suas compras.
            </p>
          </div>

          {activeError && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-3 text-xs font-semibold flex items-start gap-2">
              <AlertTriangle size={16} className="text-red-500 flex-shrink-0 mt-0.5" />
              <span>{activeError}</span>
            </div>
          )}

          {infoMessage && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl px-4 py-3 text-xs font-semibold flex items-start gap-2">
              <CheckCircle2 size={16} className="text-emerald-600 flex-shrink-0 mt-0.5" />
              <span>{infoMessage}</span>
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleCheckVerification}
              disabled={isCheckingVerify}
              className="w-full min-h-[46px] bg-neutral-900 hover:bg-neutral-800 text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-60"
            >
              {isCheckingVerify ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <CheckCircle2 size={16} />
              )}
              Já confirmei meu e-mail — Entrar
            </button>

            <button
              type="button"
              onClick={handleResendVerification}
              disabled={isResending}
              className="w-full min-h-[44px] bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 font-bold rounded-xl text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-60"
            >
              {isResending ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <RefreshCw size={15} />
              )}
              Reenviar link de confirmação
            </button>

            <button
              type="button"
              onClick={() => void signOutUser()}
              className="w-full min-h-[44px] bg-neutral-100 hover:bg-neutral-200 text-neutral-700 font-semibold rounded-xl text-sm flex items-center justify-center gap-2 transition-all"
            >
              <LogOut size={15} /> Entrar com outra conta
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative text-neutral-900 font-sans flex items-center justify-center p-4 sm:p-6">
      <div className="fixed inset-0 z-0 pointer-events-none">
        <img
          src="/assets/aistudio/790432af-dcca-4bcf-b62a-dc73a80b54f9_ce80c479.png"
          alt=""
          aria-hidden="true"
          className="w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-white/80 via-white/70 to-amber-50/80 backdrop-blur-[3px]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="relative z-10 w-full max-w-md bg-white rounded-3xl border border-neutral-200/80 shadow-xl p-6 sm:p-8"
      >
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 bg-orange-500 text-white rounded-2xl mb-3 shadow-md shadow-orange-200">
            <ShoppingCart size={28} />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
            Lista Certa
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 mt-1.5 flex items-center justify-center gap-1.5">
            <ShieldCheck size={14} className="text-emerald-600 flex-shrink-0" />
            <span>Cada usuário acessa apenas suas próprias listas</span>
          </p>
        </div>

        {mode !== 'forgot' ? (
          <div className="flex bg-neutral-100 p-1 rounded-xl gap-1 mb-5" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => switchMode('login')}
              className={`flex-1 min-h-[42px] rounded-lg text-sm font-bold transition-all whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-white text-neutral-900 shadow-sm'
                  : 'text-neutral-500 hover:text-neutral-800'
              }`}
              id="tab-auth-login"
            >
              Entrar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => switchMode('register')}
              className={`flex-1 min-h-[42px] rounded-lg text-sm font-bold transition-all whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-white text-neutral-900 shadow-sm'
                  : 'text-neutral-500 hover:text-neutral-800'
              }`}
              id="tab-auth-register"
            >
              Criar Conta
            </button>
          </div>
        ) : (
          <div className="mb-5">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-600 hover:text-orange-600 py-1"
            >
              <ArrowLeft size={14} /> Voltar para o login
            </button>
            <h2 className="text-lg font-bold text-neutral-900 mt-2">Recuperar senha</h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Informe o e-mail cadastrado para receber o link de redefinição.
            </p>
          </div>
        )}

        {activeError && (
          <div
            className="mb-4 bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-3 text-xs font-semibold flex items-start gap-2"
            role="alert"
          >
            <AlertTriangle size={16} className="text-red-500 flex-shrink-0 mt-0.5" />
            <span>{activeError}</span>
          </div>
        )}

        {infoMessage && (
          <div className="mb-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl px-4 py-3 text-xs font-semibold flex items-start gap-2">
            <CheckCircle2 size={16} className="text-emerald-600 flex-shrink-0 mt-0.5" />
            <span>{infoMessage}</span>
          </div>
        )}

        <form onSubmit={handleEmailSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <div className="space-y-1">
              <label
                htmlFor="auth-name"
                className="text-xs font-semibold text-neutral-600 ml-1 block"
              >
                Seu nome
              </label>
              <div className="relative">
                <UserIcon
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none"
                />
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  placeholder="Ex: Maria Silva"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={100}
                  required
                  className="w-full min-h-[46px] pl-10 pr-4 bg-neutral-50 border border-neutral-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                />
              </div>
            </div>
          )}

          <div className="space-y-1">
            <label
              htmlFor="auth-email"
              className="text-xs font-semibold text-neutral-600 ml-1 block"
            >
              E-mail
            </label>
            <div className="relative">
              <Mail
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none"
              />
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                placeholder="seu@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full min-h-[46px] pl-10 pr-4 bg-neutral-50 border border-neutral-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
              />
            </div>
          </div>

          {mode !== 'forgot' && (
            <div className="space-y-1">
              <div className="flex items-center justify-between ml-1">
                <label
                  htmlFor="auth-password"
                  className="text-xs font-semibold text-neutral-600"
                >
                  Senha
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-xs font-semibold text-orange-600 hover:text-orange-700"
                  >
                    Esqueci minha senha
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none"
                />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  placeholder="Mínimo 6 caracteres"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={6}
                  required
                  className="w-full min-h-[46px] pl-10 pr-11 bg-neutral-50 border border-neutral-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-neutral-400 hover:text-neutral-700"
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
          )}

          {mode === 'register' && (
            <div className="space-y-1">
              <label
                htmlFor="auth-confirm-password"
                className="text-xs font-semibold text-neutral-600 ml-1 block"
              >
                Confirmar senha
              </label>
              <div className="relative">
                <Lock
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none"
                />
                <input
                  id="auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Repita a senha"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={6}
                  required
                  className="w-full min-h-[46px] pl-10 pr-4 bg-neutral-50 border border-neutral-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || isGoogleLoading}
            className="w-full min-h-[48px] bg-neutral-900 hover:bg-neutral-800 active:scale-[0.99] text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2 transition-all shadow-md shadow-neutral-200 disabled:opacity-60 mt-2"
            id="btn-auth-submit"
          >
            {isSubmitting && <Loader2 size={16} className="animate-spin" />}
            {mode === 'login'
              ? 'Entrar na minha conta'
              : mode === 'register'
                ? 'Criar minha conta individual'
                : 'Enviar link de recuperação'}
          </button>
        </form>

        {mode !== 'forgot' && (
          <>
            <div className="relative my-5 flex items-center justify-center">
              <div className="border-t border-neutral-200 w-full" />
              <span className="bg-white px-3 text-xs font-semibold text-neutral-400 flex-shrink-0">
                ou
              </span>
              <div className="border-t border-neutral-200 w-full" />
            </div>

            <button
              type="button"
              onClick={handleGoogleAuth}
              disabled={isGoogleLoading || isSubmitting}
              className="w-full min-h-[46px] bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-200 hover:border-orange-300 font-bold rounded-xl text-sm flex items-center justify-center gap-2.5 transition-all shadow-xs disabled:opacity-60"
              id="btn-auth-google"
            >
              {isGoogleLoading ? (
                <Loader2 size={17} className="animate-spin text-orange-500" />
              ) : (
                <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12S6.8 21.5 12 21.5c6.9 0 9.1-4.8 9.1-7.3 0-.5-.1-.9-.1-1.3H12z"
                  />
                  <path
                    fill="#34A853"
                    d="M3.7 7.4l3.2 2.3C7.7 7.8 9.7 6.5 12 6.5c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 8.3 2.5 5.1 4.6 3.7 7.4z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M12 21.5c2.6 0 4.8-.9 6.4-2.3l-3-2.5c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5c1.5 3.2 4.8 5.4 8.8 5.4z"
                  />
                  <path
                    fill="#4285F4"
                    d="M21.1 14.2c0-.5-.1-.9-.1-1.3H12v3.9h5.5c-.3 1.4-1.2 2.5-2.1 3.2l3 2.5c1.8-1.6 2.7-4.1 2.7-8.3z"
                  />
                </svg>
              )}
              {mode === 'register' ? 'Cadastrar com Google' : 'Entrar com Google'}
            </button>
          </>
        )}
      </motion.div>
    </div>
  );
};
