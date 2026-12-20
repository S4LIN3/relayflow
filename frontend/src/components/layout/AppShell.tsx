import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  Blocks,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  GitBranch,
  KeyRound,
  LayoutGrid,
  LogOut,
  MessageSquare,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Rocket,
  Settings,
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { Badge, type BadgeTone, formatRole } from '../ui';

interface AppShellProps {
  title: string;
  statusLabel?: string;
  statusTone?: BadgeTone;
  statusPulse?: boolean;
  headerLeft?: ReactNode;
  headerAction?: ReactNode;
  children: ReactNode;
  fullBleed?: boolean;
}

const navGroups = [
  {
    label: 'Build',
    items: [
      { to: '/', label: 'Overview', icon: LayoutGrid, end: true },
      { to: '/workflows', label: 'Workflows', icon: GitBranch },
      { to: '/nodes', label: 'Nodes & Integrations', icon: Blocks },
    ],
  },
  {
    label: 'Run',
    items: [{ to: '/executions', label: 'Executions', icon: Activity }],
  },
  {
    label: 'Agents',
    items: [
      { to: '/agents', label: 'Agent Studio', icon: Bot },
      { to: '/playground', label: 'Playground', icon: MessageSquare },
      { to: '/multi-agent', label: 'Multi-Agent', icon: Network },
      { to: '/knowledge', label: 'Knowledge Base', icon: BookOpen },
      { to: '/publish', label: 'Publish & Deploy', icon: Rocket },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { to: '/credentials', label: 'Credentials & Variables', icon: KeyRound },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

const SIDEBAR_STORAGE_KEY = 'relayflow-sidebar-expanded';

export function AppShell({
  title,
  statusLabel,
  statusTone = 'neutral',
  statusPulse = false,
  headerLeft,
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
      const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === null) return window.innerWidth >= 1280;
      return saved === 'true';
    } catch {
      return true;
    }
  });

  const [wsOpen, setWsOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const wsRef = useRef<HTMLDivElement | null>(null);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (wsRef.current && !wsRef.current.contains(e.target as Node)) {
        setWsOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setWsOpen(false);
        setUserMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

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

  const activeWorkspace =
    workspaces.find((ws) => ws.id === activeWorkspaceId) ?? workspaces[0] ?? null;

  const initials = (user?.full_name ?? 'RF')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    [
      'h-9 rounded-md flex items-center text-[14px] leading-5 transition-colors duration-fast ease-standard',
      expanded ? 'w-full px-2.5 gap-2.5 justify-start' : 'w-10 justify-center mx-auto',
      isActive
        ? 'bg-brand-50 text-brand-700 font-semibold'
        : 'text-text-secondary font-normal hover:bg-hover hover:text-text-primary',
    ].join(' ');

  return (
    <div
      className={[
        'flex w-full bg-canvas text-text-primary',
        fullBleed ? 'h-screen overflow-hidden' : 'min-h-screen',
      ].join(' ')}
    >
      {/* Sidebar — 240px expanded (default), 64px collapsed */}
      <aside
        className={[
          'shrink-0 bg-surface border-r border-border flex flex-col justify-between sticky top-0 h-screen transition-[width] duration-panel ease-standard z-30',
          expanded ? 'w-60' : 'w-16',
        ].join(' ')}
      >
        {/* Top section: Brand + Workspace Switcher + Nav */}
        <div className="flex flex-col min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-4">
          {/* Logo */}
          <div
            className={[
              'flex items-center mb-4',
              expanded ? 'justify-between px-1' : 'justify-center',
            ].join(' ')}
          >
            <NavLink
              to="/"
              aria-label="RelayFlow home"
              className="flex items-center gap-2.5 min-w-0"
            >
              <span className="w-8 h-8 rounded-md bg-brand-700 flex items-center justify-center text-text-on-brand shrink-0">
                <svg
                  className="w-[18px] h-[18px]"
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
              </span>
              {expanded && (
                <span className="text-[16px] font-bold tracking-[-0.01em] text-text-primary truncate">
                  RelayFlow
                </span>
              )}
            </NavLink>
          </div>

          {/* Workspace switcher */}
          {workspaces.length > 0 && (
            <div ref={wsRef} className="relative mb-5">
              <button
                type="button"
                onClick={() => setWsOpen((v) => !v)}
                aria-expanded={wsOpen}
                aria-haspopup="listbox"
                aria-label="Switch workspace"
                title={expanded ? undefined : activeWorkspace?.name ?? 'Switch workspace'}
                className={[
                  'w-full h-10 rounded-md border border-border bg-subtle hover:bg-hover transition-colors duration-fast flex items-center',
                  expanded ? 'px-2.5 justify-between gap-2' : 'justify-center',
                ].join(' ')}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 rounded-sm bg-brand-100 text-brand-700 text-[11px] font-semibold flex items-center justify-center shrink-0">
                    {(activeWorkspace?.name ?? 'W').charAt(0).toUpperCase()}
                  </span>
                  {expanded && (
                    <span className="text-[13px] font-medium text-text-primary truncate">
                      {activeWorkspace?.name ?? 'Workspace'}
                    </span>
                  )}
                </div>
                {expanded && (
                  <ChevronDown className="w-4 h-4 text-text-muted shrink-0" aria-hidden="true" />
                )}
              </button>

              {wsOpen && (
                <div
                  role="listbox"
                  aria-label="Workspaces"
                  className={[
                    'absolute z-50 mt-1.5 rounded-lg bg-surface border border-border shadow-md p-1.5',
                    expanded ? 'left-0 right-0' : 'left-14 top-0 w-56 mt-0',
                  ].join(' ')}
                >
                  <div className="px-2 py-1 text-[12px] font-medium text-text-muted">
                    Workspaces
                  </div>
                  {workspaces.map((ws) => {
                    const selected = ws.id === activeWorkspace?.id;
                    return (
                      <button
                        key={ws.id}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => {
                          setActiveWorkspaceId(ws.id);
                          setWsOpen(false);
                        }}
                        className="w-full h-[34px] px-2 rounded-sm flex items-center justify-between gap-2 text-[13px] text-text-primary hover:bg-hover transition-colors duration-fast"
                      >
                        <span className="truncate">{ws.name}</span>
                        {selected && (
                          <Check className="w-4 h-4 text-brand-700 shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                  <div className="h-px bg-border my-1" />
                  <button
                    type="button"
                    onClick={() => {
                      setWsOpen(false);
                      navigate('/settings');
                    }}
                    className="w-full h-[34px] px-2 rounded-sm flex items-center gap-2 text-[13px] font-medium text-text-secondary hover:bg-hover hover:text-text-primary transition-colors duration-fast"
                  >
                    <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Create workspace</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Navigation groups */}
          <nav aria-label="Primary" className="flex flex-col gap-5">
            {navGroups.map((group) => (
              <div key={group.label} className="flex flex-col gap-1">
                {expanded ? (
                  <div className="px-2.5 pb-0.5 text-[12px] font-medium text-text-muted">
                    {group.label}
                  </div>
                ) : (
                  <div className="h-px bg-border mx-2 mb-1" role="separator" />
                )}
                {group.items.map(({ to, label, icon: Icon, end }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    title={expanded ? undefined : label}
                    aria-label={label}
                    className={linkClass}
                  >
                    <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    {expanded && <span className="truncate">{label}</span>}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
        </div>

        {/* Bottom section: Collapse toggle + User menu */}
        <div className="border-t border-border p-3 flex flex-col gap-2">
          <button
            type="button"
            onClick={toggleSidebar}
            title={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
            aria-label={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
            className={[
              'h-8 rounded-md flex items-center text-[13px] text-text-secondary hover:bg-hover hover:text-text-primary transition-colors duration-fast',
              expanded ? 'w-full px-2.5 gap-2 justify-start' : 'w-10 justify-center mx-auto',
            ].join(' ')}
          >
            {expanded ? (
              <>
                <PanelLeftClose className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>Collapse</span>
              </>
            ) : (
              <PanelLeftOpen className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            )}
          </button>

          <div ref={userMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setUserMenuOpen((v) => !v)}
              aria-expanded={userMenuOpen}
              aria-haspopup="menu"
              aria-label="Account menu"
              title={expanded ? undefined : user?.full_name ?? 'Account'}
              className={[
                'w-full rounded-md hover:bg-hover transition-colors duration-fast flex items-center',
                expanded ? 'p-1.5 gap-2.5 justify-between' : 'p-1 justify-center',
              ].join(' ')}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-brand-100 text-brand-800 flex items-center justify-center text-[12px] font-semibold shrink-0">
                  {initials}
                </div>
                {expanded && (
                  <div className="min-w-0 text-left leading-tight">
                    <div className="text-[13px] font-medium text-text-primary truncate">
                      {user?.full_name ?? 'Account'}
                    </div>
                    <div className="text-[12px] text-text-muted truncate">
                      {formatRole(activeWorkspace?.role)}
                    </div>
                  </div>
                )}
              </div>
              {expanded && (
                <ChevronDown className="w-4 h-4 text-text-muted shrink-0" aria-hidden="true" />
              )}
            </button>

            {userMenuOpen && (
              <div
                role="menu"
                aria-label="Account options"
                className={[
                  'absolute z-50 bottom-full mb-1.5 rounded-lg bg-surface border border-border shadow-md p-1.5',
                  expanded ? 'left-0 right-0' : 'left-14 bottom-0 mb-0 w-52',
                ].join(' ')}
              >
                <div className="px-2 py-1.5 border-b border-border mb-1">
                  <div className="text-[13px] font-medium text-text-primary truncate">
                    {user?.full_name ?? 'Account'}
                  </div>
                  <div className="text-[12px] text-text-muted truncate">{user?.email ?? ''}</div>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    navigate('/settings');
                  }}
                  className="w-full h-[34px] px-2 rounded-sm flex items-center gap-2 text-[13px] text-text-primary hover:bg-hover transition-colors duration-fast"
                >
                  <Settings className="w-4 h-4 text-text-secondary" strokeWidth={1.75} />
                  <span>Workspace settings</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    clearSession();
                    navigate('/auth');
                  }}
                  className="w-full h-[34px] px-2 rounded-sm flex items-center gap-2 text-[13px] text-danger-text hover:bg-danger-bg transition-colors duration-fast"
                >
                  <LogOut className="w-4 h-4" strokeWidth={1.75} />
                  <span>Sign out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div
        className={[
          'flex-1 min-w-0 flex flex-col',
          fullBleed ? 'h-screen min-h-0 overflow-hidden' : '',
        ].join(' ')}
      >
        <header className="h-16 px-8 bg-surface border-b border-border flex items-center justify-between gap-4 sticky top-0 z-20 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {headerLeft}
            <h1 className="text-[24px] leading-8 font-bold tracking-[-0.02em] text-text-primary truncate">
              {title}
            </h1>
            {statusLabel && (
              <Badge tone={statusTone} pulse={statusPulse}>
                {statusLabel}
              </Badge>
            )}
          </div>

          {headerAction && (
            <div className="flex items-center gap-2 shrink-0">{headerAction}</div>
          )}
        </header>

        <main
          className={
            fullBleed
              ? 'flex-1 flex flex-col min-h-0'
              : 'flex-1 w-full px-6 lg:px-8 py-6 flex flex-col gap-6'
          }
        >
          {children}
        </main>
      </div>
    </div>
  );
}
