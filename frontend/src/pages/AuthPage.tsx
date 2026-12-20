import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { Badge, Button } from '../components/ui';
import { useAuthStore } from '../store/authStore';

export function AuthPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const setWorkspaces = useAuthStore((s) => s.setWorkspaces);

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not reach RelayFlow. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-canvas">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex bg-canvas border-r border-border auth-dots p-12 flex-col justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-md bg-brand-700 flex items-center justify-center text-text-on-brand">
            <svg
              className="w-5 h-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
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
          <span className="text-[18px] font-bold tracking-[-0.02em] text-text-primary">
            RelayFlow
          </span>
        </div>

        <div className="max-w-[460px] space-y-6 my-auto">
          <h1 className="text-[40px] leading-[44px] font-bold tracking-[-0.03em] text-text-primary">
            Reliable workflows, built from the ground up.
          </h1>
          <p className="text-[14px] leading-6 text-text-secondary">
            Self-hostable node-based automation with encrypted credentials, isolated execution
            workers, and real-time run traces.
          </p>

          {/* Sample execution preview card */}
          <div className="bg-surface border border-border rounded-lg p-5 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[13px] text-text-secondary">
                POST /hooks/leads-inbound
              </span>
              <Badge tone="success">200 OK</Badge>
            </div>
            <div className="h-px bg-border" />
            <div className="grid grid-cols-3 gap-2.5 text-[13px] tabular-nums">
              <div className="bg-subtle rounded-md p-2.5">
                <div className="font-mono text-[12px] font-medium text-text-primary">trigger</div>
                <div className="text-text-muted mt-0.5">12 ms</div>
              </div>
              <div className="bg-subtle rounded-md p-2.5">
                <div className="font-mono text-[12px] font-medium text-text-primary">logic.if</div>
                <div className="text-text-muted mt-0.5">4 ms</div>
              </div>
              <div className="bg-subtle rounded-md p-2.5">
                <div className="font-mono text-[12px] font-medium text-text-primary">http.req</div>
                <div className="text-text-muted mt-0.5">184 ms</div>
              </div>
            </div>
          </div>
        </div>

        <div />
      </div>

      {/* Right Auth Card */}
      <div className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-[440px] bg-surface border border-border rounded-xl p-10 shadow-xs space-y-6">
          <div className="space-y-1.5">
            <h2 className="text-[24px] leading-8 font-bold tracking-[-0.02em] text-text-primary">
              {mode === 'login' ? 'Sign in to RelayFlow' : 'Create your account'}
            </h2>
            <p className="text-[14px] leading-5 text-text-secondary">
              {mode === 'login'
                ? 'Access your workspaces, workflows, and execution history.'
                : 'A default workspace with Owner permissions will be created for you.'}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 bg-subtle border border-border rounded-md p-1 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={[
                'h-8 rounded-sm text-[13px] font-medium transition-colors duration-fast',
                mode === 'login'
                  ? 'bg-surface text-text-primary shadow-xs'
                  : 'text-text-secondary hover:text-text-primary',
              ].join(' ')}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={[
                'h-8 rounded-sm text-[13px] font-medium transition-colors duration-fast',
                mode === 'register'
                  ? 'bg-surface text-text-primary shadow-xs'
                  : 'text-text-secondary hover:text-text-primary',
              ].join(' ')}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="full-name"
                    className="block text-[14px] font-medium text-text-primary"
                  >
                    Full name
                  </label>
                  <input
                    id="full-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Kim"
                    className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px] text-text-primary placeholder:text-text-disabled focus:border-brand-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="workspace-name"
                    className="block text-[14px] font-medium text-text-primary"
                  >
                    Workspace name <span className="font-normal text-text-muted">(optional)</span>
                  </label>
                  <input
                    id="workspace-name"
                    type="text"
                    value={workspaceName}
                    onChange={(e) => setWorkspaceName(e.target.value)}
                    placeholder="Acme Automation"
                    className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px] text-text-primary placeholder:text-text-disabled focus:border-brand-500"
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label htmlFor="email" className="block text-[14px] font-medium text-text-primary">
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
                className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px] text-text-primary placeholder:text-text-disabled focus:border-brand-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="password" className="block text-[14px] font-medium text-text-primary">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter password'}
                  className="w-full h-[38px] pl-3 pr-10 rounded-md border border-border-strong bg-surface text-[14px] text-text-primary placeholder:text-text-disabled focus:border-brand-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="w-8 h-8 flex items-center justify-center rounded-sm absolute right-1 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {mode === 'register' && (
                <p className="text-[13px] text-text-muted">Must be at least 8 characters.</p>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-md border border-danger-solid/25 bg-danger-bg px-3.5 py-2.5 text-[13px] text-danger-text"
              >
                {error}
              </div>
            )}

            <Button type="submit" variant="primary" size="lg" loading={loading} className="w-full">
              {loading
                ? 'Please wait…'
                : mode === 'login'
                  ? 'Sign in'
                  : 'Create account'}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
