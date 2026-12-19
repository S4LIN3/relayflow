import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutGrid,
  GitBranch,
  Activity,
  Blocks,
  KeyRound,
  Settings,
  LogOut,
  Plus,
  Bot,
  BookOpen,
  MessageSquare,
  Network,
  Rocket,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';

interface AppShellProps {
  title: string;
  statusLabel?: string;
  statusTone?: 'success' | 'warning' | 'neutral';
  headerAction?: ReactNode;
  children: ReactNode;
  fullBleed?: boolean;
}

const navItems = [
  { to: '/', label: 'Overview', icon: LayoutGrid, end: true },
  { to: '/workflows', label: 'Workflows', icon: GitBranch },
  { to: '/executions', label: 'Execution Monitor', icon: Activity },
  { to: '/nodes', label: 'Nodes & Integrations', icon: Blocks },
  { to: '/credentials', label: 'Credentials Vault', icon: KeyRound },
];

const agentNavItems = [
  { to: '/agents', label: 'Agent Studio', icon: Bot },
  { to: '/knowledge', label: 'Knowledge Base', icon: BookOpen },
  { to: '/playground', label: 'Playground', icon: MessageSquare },
  { to: '/multi-agent', label: 'Multi-Agent', icon: Network },
  { to: '/publish', label: 'Publish & Deploy', icon: Rocket },
];

const SIDEBAR_STORAGE_KEY = 'relayflow-sidebar-expanded';

export function AppShell({
  title,
  statusLabel,
  statusTone = 'success',
  headerAction,
  children,
  fullBleed = false,
}: AppShellProps) {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const workspaces = useAuthStore((s) => s.workspaces);
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const setActiveWorkspaceId = useAuthStore((s) => s.setActiveWorkspaceId);
  const clearSession = useAuthStore((s) => s.clearSession);

  const [expanded, setExpanded] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  function toggleSidebar() {
    setExpanded((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  const initials = (user?.full_name ?? 'RF')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const statusClasses =
    statusTone === 'success'
      ? 'bg-success-container text-on-success-container'
      : statusTone === 'warning'
        ? 'bg-warning-container text-on-warning-container'
        : 'bg-surface-container text-on-surface-variant';

  const statusDotClasses =
    statusTone === 'success'
      ? 'bg-success'
      : statusTone === 'warning'
        ? 'bg-secondary-container'
        : 'bg-outline';

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    [
      'h-10 rounded flex items-center transition-colors duration-100 relative',
      expanded ? 'w-full px-2.5 gap-2.5 justify-start' : 'w-10 justify-center',
      isActive
        ? 'bg-surface-variant text-primary'
        : 'text-on-surface-variant hover:bg-surface-low hover:text-on-surface',
    ].join(' ');

  return (
    <div
      className={[
        'flex w-full bg-surface text-on-surface',
        fullBleed ? 'h-screen overflow-hidden' : 'min-h-screen',
      ].join(' ')}
    >
      {/* Collapsible Sidebar (64px collapsed / 224px expanded) */}
      <aside
        className={[
          'shrink-0 bg-surface-lowest border-r border-surface-container flex flex-col justify-between py-4 sticky top-0 h-screen transition-[width] duration-150 overflow-y-auto overflow-x-hidden',
          expanded ? 'w-56 px-3' : 'w-16 items-center',
        ].join(' ')}
      >
        <div className={`flex flex-col gap-5 ${expanded ? 'w-full' : 'items-center'}`}>
          {/* Brand + Collapse Toggle */}
          {expanded ? (
            <div className="flex items-center justify-between w-full px-0.5">
              <NavLink
                to="/"
                aria-label="RelayFlow Home"
                className="flex items-center gap-2.5 min-w-0"
              >
                <span className="w-10 h-10 rounded bg-primary flex items-center justify-center text-on-primary hover:bg-primary-container transition-colors duration-100 shrink-0">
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
                </span>
                <span className="font-headline text-[17px] font-semibold tracking-[-0.2px] text-on-surface truncate">
                  RelayFlow
                </span>
              </NavLink>

              <button
                type="button"
                onClick={toggleSidebar}
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
                className="w-8 h-8 rounded flex items-center justify-center text-on-surface-variant hover:bg-surface-low hover:text-on-surface transition-colors duration-100 shrink-0"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={toggleSidebar}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="group relative w-10 h-10 rounded bg-primary flex items-center justify-center text-on-primary hover:bg-primary-container transition-colors duration-100 shrink-0"
            >
              <svg
                className="w-5 h-5 transition-opacity duration-100 group-hover:opacity-0"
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
              <PanelLeftOpen className="w-5 h-5 absolute inset-0 m-auto opacity-0 group-hover:opacity-100 transition-opacity duration-100" />
            </button>
          )}

          <nav
            aria-label="Primary"
            className={`flex flex-col gap-1 ${expanded ? 'w-full' : 'items-center'}`}
          >
            {expanded && (
              <span className="px-2.5 pb-1 font-mono text-[10px] uppercase tracking-wider text-outline">
                Workflows
              </span>
            )}
            {navItems.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                title={expanded ? undefined : label}
                aria-label={label}
                className={linkClass}
              >
                <Icon className="w-5 h-5 shrink-0" strokeWidth={1.9} />
                {expanded && <span className="text-[13px] font-medium truncate">{label}</span>}
              </NavLink>
            ))}

            <div
              className={
                expanded ? 'w-full h-px bg-surface-container my-2' : 'w-6 h-px bg-surface-container my-1.5'
              }
              role="separator"
            />

            {expanded && (
              <span className="px-2.5 pb-1 font-mono text-[10px] uppercase tracking-wider text-outline">
                Agent Studio
              </span>
            )}
            {agentNavItems.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                title={expanded ? undefined : label}
                aria-label={label}
                className={linkClass}
              >
                <Icon className="w-5 h-5 shrink-0" strokeWidth={1.9} />
                {expanded && <span className="text-[13px] font-medium truncate">{label}</span>}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className={`flex flex-col gap-1.5 pt-4 ${expanded ? 'w-full' : 'items-center'}`}>
          <NavLink
            to="/settings"
            title={expanded ? undefined : 'Workspace Settings'}
            aria-label="Workspace Settings"
            className={linkClass}
          >
            <Settings className="w-5 h-5 shrink-0" strokeWidth={1.9} />
            {expanded && <span className="text-[13px] font-medium truncate">Settings</span>}
          </NavLink>
          <button
            type="button"
            onClick={() => {
              clearSession();
              navigate('/auth');
            }}
            title={expanded ? undefined : 'Sign out'}
            aria-label="Sign out"
            className={[
              'h-10 rounded flex items-center text-on-surface-variant hover:bg-error-container hover:text-error transition-colors duration-100',
              expanded ? 'w-full px-2.5 gap-2.5 justify-start' : 'w-10 justify-center',
            ].join(' ')}
          >
            <LogOut className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
            {expanded && <span className="text-[13px] font-medium truncate">Sign out</span>}
          </button>

          <div
            className={`flex items-center gap-2.5 mt-1 ${expanded ? 'px-1.5 py-1' : 'justify-center'}`}
            title={user ? `${user.full_name} · ${user.email}` : 'Account'}
          >
            <div className="w-9 h-9 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center text-xs font-medium shrink-0">
              {initials}
            </div>
            {expanded && (
              <div className="min-w-0 leading-tight">
                <div className="text-xs font-medium text-on-surface truncate">
                  {user?.full_name ?? 'Account'}
                </div>
                <div className="text-[11px] text-outline truncate">{user?.email ?? ''}</div>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div
        className={`flex-1 min-w-0 flex flex-col ${fullBleed ? 'h-screen min-h-0 overflow-hidden' : ''}`}
      >
        <header className="h-16 px-6 bg-surface-lowest border-b border-surface-container flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="font-headline text-[20px] font-semibold tracking-[-0.15px] text-on-surface truncate">
              {title}
            </h1>
            {statusLabel && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${statusClasses}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${statusDotClasses}`} />
                {statusLabel}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {workspaces.length > 0 && (
              <select
                aria-label="Active workspace"
                value={activeWorkspaceId ?? ''}
                onChange={(e) => setActiveWorkspaceId(e.target.value)}
                className="h-9 px-3 rounded border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))}
              </select>
            )}

            {headerAction ?? (
              <button
                type="button"
                onClick={() => navigate('/workflows')}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-container transition-colors duration-100"
              >
                <Plus className="w-4 h-4" />
                <span>Workflows</span>
              </button>
            )}
          </div>
        </header>

        <main
          className={
            fullBleed
              ? 'flex-1 flex flex-col min-h-0'
              : 'flex-1 p-6 w-full flex flex-col gap-6'
          }
        >
          {children}
        </main>
      </div>
    </div>
  );
}
