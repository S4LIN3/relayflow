import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { useAuthStore } from '../store/authStore';

export function AuthPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const setWorkspaces = useAuthStore((s) => s.setWorkspaces);

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.register({
              email,
              password,
              full_name: fullName,
              workspace_name: workspaceName.trim() || undefined,
            });

      setSession({
        accessToken: session.tokens.access_token,
        refreshToken: session.tokens.refresh_token,
        user: session.user,
        defaultWorkspaceId: session.default_workspace_id,
      });
      const workspaces = await api.listWorkspaces();
      setWorkspaces(workspaces);
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reach RelayFlow API.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-surface">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:col-span-6 bg-surface-lowest border-r border-surface-container canvas-dots p-12 flex-col justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded bg-primary flex items-center justify-center text-on-primary">
            <svg
              className="w-5 h-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="4" width="6" height="6" rx="1.5" />
              <rect x="15" y="4" width="6" height="6" rx="1.5" />
              <rect x="9" y="14" width="6" height="6" rx="1.5" />
              <path d="M6 10v2a2 2 0 0 0 2 2h1" />
              <path d="M18 10v2a2 2 0 0 1-2 2h-1" />
            </svg>
          </div>
          <span className="font-headline text-[22px] font-semibold tracking-[-0.2px] text-on-surface">
            RelayFlow
          </span>
        </div>

        <div className="max-w-md space-y-6">
          <h1 className="font-headline text-[36px] leading-[42px] font-semibold tracking-[-0.5px] text-on-surface">
            Reliable workflows, built from the ground up.
          </h1>
          <p className="text-[15px] leading-relaxed text-on-surface-variant">
            Self-hostable node-based automation with encrypted credentials, isolated execution
            workers, and real-time run traces.
          </p>

          {/* Compact schematic preview card */}
          <div className="bg-surface-lowest border border-outline-variant rounded-md p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs text-on-surface-variant">
                POST /hooks/leads-inbound
              </span>
              <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container text-xs font-medium">
                200 OK
              </span>
            </div>
            <div className="h-px bg-surface-container" />
            <div className="grid grid-cols-3 gap-2 font-mono text-xs text-on-surface-variant tabular-nums">
              <div className="bg-surface-low rounded p-2">
                <div className="text-on-surface font-medium">trigger</div>
                <div>12ms</div>
              </div>
              <div className="bg-surface-low rounded p-2">
                <div className="text-on-surface font-medium">logic.if</div>
                <div>4ms</div>
              </div>
              <div className="bg-surface-low rounded p-2">
                <div className="text-on-surface font-medium">http.req</div>
                <div>184ms</div>
              </div>
            </div>
          </div>
        </div>

        <p className="font-mono text-xs text-outline">
          Modular monolith · FastAPI · PostgreSQL · Redis
        </p>
      </div>

      {/* Right Auth Form */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-surface-lowest border border-surface-container rounded-md p-8 shadow-sm space-y-6">
          <div className="space-y-1.5">
            <h2 className="font-headline text-[24px] font-semibold tracking-[-0.25px] text-on-surface">
              {mode === 'login' ? 'Sign in to RelayFlow' : 'Create your account'}
            </h2>
            <p className="text-sm text-on-surface-variant">
              {mode === 'login'
                ? 'Access your workspaces, workflows, and execution history.'
                : 'A default workspace with owner permissions will be created for you.'}
            </p>
          </div>

          <div
            role="tablist"
            className="grid grid-cols-2 bg-surface-container rounded p-1 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`h-8 rounded-sm text-sm font-medium transition-colors duration-100 ${
                mode === 'login'
                  ? 'bg-surface-lowest text-on-surface shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`h-8 rounded-sm text-sm font-medium transition-colors duration-100 ${
                mode === 'register'
                  ? 'bg-surface-lowest text-on-surface shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded border border-error/30 bg-error-container px-3.5 py-2.5 text-sm text-on-error-container"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="full-name" className="block text-xs font-medium text-on-surface-variant">
                    Full Name
                  </label>
                  <input
                    id="full-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Kim"
                    className="w-full h-10 px-3 rounded border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="workspace-name" className="block text-xs font-medium text-on-surface-variant">
                    Workspace Name <span className="text-outline">(optional)</span>
                  </label>
                  <input
                    id="workspace-name"
                    type="text"
                    value={workspaceName}
                    onChange={(e) => setWorkspaceName(e.target.value)}
                    placeholder="Acme Automation"
                    className="w-full h-10 px-3 rounded border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label htmlFor="email" className="block text-xs font-medium text-on-surface-variant">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full h-10 px-3 rounded border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="password" className="block text-xs font-medium text-on-surface-variant">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'Minimum 8 characters' : '••••••••'}
                className="w-full h-10 px-3 rounded border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-10 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-container disabled:opacity-60 transition-colors duration-100"
            >
              {loading
                ? 'Please wait…'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Workspace & Account'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
