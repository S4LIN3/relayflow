import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { Button, EmptyState, Modal, useToast } from '../components/ui';
import { useAuthStore } from '../store/authStore';
import type { CredentialRecord } from '../types';

const VAR_KEY_RE = /^[A-Z][A-Z0-9_]*$/;

export function CredentialsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);

  const [credName, setCredName] = useState('');
  const [credType, setCredType] = useState<CredentialRecord['type']>('api_key');
  const [secretValue, setSecretValue] = useState('');
  const [showSecret, setShowSecret] = useState(false);

  const [varKey, setVarKey] = useState('');
  const [varValue, setVarValue] = useState('');
  const [varKeyError, setVarKeyError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<CredentialRecord | null>(null);

  const credsQuery = useQuery({
    queryKey: ['credentials', activeWorkspaceId],
    queryFn: () => api.listCredentials(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  const varsQuery = useQuery({
    queryKey: ['variables', activeWorkspaceId],
    queryFn: () => api.listVariables(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  const createCredMutation = useMutation({
    mutationFn: () =>
      api.createCredential(activeWorkspaceId!, {
        name: credName.trim(),
        type: credType,
        payload: { token: secretValue },
      }),
    onSuccess: () => {
      setCredName('');
      setSecretValue('');
      setShowSecret(false);
      showToast('Credential encrypted and saved.');
      queryClient.invalidateQueries({ queryKey: ['credentials', activeWorkspaceId] });
    },
    onError: (err) =>
      showToast(err instanceof ApiError ? err.message : 'Could not store credential.', 'error'),
  });

  const deleteCredMutation = useMutation({
    mutationFn: (id: string) => api.deleteCredential(activeWorkspaceId!, id),
    onSuccess: () => {
      setDeleteTarget(null);
      showToast('Credential deleted.');
      queryClient.invalidateQueries({ queryKey: ['credentials', activeWorkspaceId] });
    },
    onError: () => showToast('Could not delete credential.', 'error'),
  });

  const createVarMutation = useMutation({
    mutationFn: () =>
      api.createVariable(activeWorkspaceId!, {
        key: varKey.trim(),
        value: varValue,
      }),
    onSuccess: () => {
      setVarKey('');
      setVarValue('');
      setVarKeyError(null);
      showToast('Variable added.');
      queryClient.invalidateQueries({ queryKey: ['variables', activeWorkspaceId] });
    },
    onError: (err) =>
      showToast(err instanceof ApiError ? err.message : 'Could not save variable.', 'error'),
  });

  const deleteVarMutation = useMutation({
    mutationFn: (id: string) => api.deleteVariable(activeWorkspaceId!, id),
    onSuccess: () => {
      showToast('Variable deleted.');
      queryClient.invalidateQueries({ queryKey: ['variables', activeWorkspaceId] });
    },
  });

  function onAddCred(e: FormEvent) {
    e.preventDefault();
    if (!credName.trim() || !secretValue.trim()) return;
    createCredMutation.mutate();
  }

  function onAddVar(e: FormEvent) {
    e.preventDefault();
    const key = varKey.trim();
    if (!VAR_KEY_RE.test(key)) {
      setVarKeyError('Use uppercase letters, digits, and underscores (starting with a letter).');
      return;
    }
    setVarKeyError(null);
    createVarMutation.mutate();
  }

  async function copyRef(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      showToast('Credential reference copied.');
    } catch {
      // ignore
    }
  }

  const creds = credsQuery.data ?? [];
  const vars = varsQuery.data ?? [];

  return (
    <AppShell
      title="Credentials & variables"
      statusLabel="Encrypted at rest"
      statusTone="success"
    >
      <div className="w-full flex flex-col gap-6">
        {/* Card 1: Encrypted credential vault */}
        <section className="bg-surface border border-border rounded-lg overflow-hidden shadow-xs">
          <div className="px-6 py-5 border-b border-border flex items-start gap-3">
            <span className="w-9 h-9 rounded-md bg-brand-50 text-brand-700 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-[18px] h-[18px]" strokeWidth={1.75} />
            </span>
            <div>
              <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">
                Encrypted credential vault
              </h2>
              <p className="text-[13px] text-text-muted mt-0.5">
                Payloads are encrypted before storage and never returned to the browser.
              </p>
            </div>
          </div>

          <form
            onSubmit={onAddCred}
            className="px-6 py-5 bg-subtle border-b border-border grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
          >
            <div className="md:col-span-4 space-y-1.5">
              <label
                htmlFor="cred-name"
                className="block text-[14px] font-medium text-text-primary"
              >
                Credential name
              </label>
              <input
                id="cred-name"
                type="text"
                required
                value={credName}
                onChange={(e) => setCredName(e.target.value)}
                placeholder="e.g. Stripe live"
                className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px] placeholder:text-text-disabled focus:border-brand-500"
              />
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <label
                htmlFor="cred-type"
                className="block text-[14px] font-medium text-text-primary"
              >
                Type
              </label>
              <select
                id="cred-type"
                value={credType}
                onChange={(e) => setCredType(e.target.value as CredentialRecord['type'])}
                className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px] focus:border-brand-500"
              >
                <option value="api_key">API key</option>
                <option value="bearer">Bearer token</option>
                <option value="basic">Basic auth</option>
                <option value="oauth2">OAuth 2.0</option>
                <option value="database">Database</option>
                <option value="custom">Custom</option>
              </select>
            </div>

            <div className="md:col-span-4 space-y-1.5">
              <label
                htmlFor="cred-secret"
                className="block text-[14px] font-medium text-text-primary"
              >
                Secret value
              </label>
              <div className="relative">
                <input
                  id="cred-secret"
                  type={showSecret ? 'text' : 'password'}
                  required
                  value={secretValue}
                  onChange={(e) => setSecretValue(e.target.value)}
                  placeholder="Enter secret or token"
                  className="w-full h-[38px] pl-3 pr-9 rounded-md border border-border-strong bg-surface font-mono text-[13px] placeholder:font-sans placeholder:text-text-disabled focus:border-brand-500"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((v) => !v)}
                  aria-label={showSecret ? 'Hide secret' : 'Show secret'}
                  className="w-8 h-8 flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary rounded-sm"
                >
                  {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="md:col-span-2">
              <Button
                type="submit"
                variant="primary"
                loading={createCredMutation.isPending}
                icon={<Plus className="w-4 h-4" />}
                className="w-full"
              >
                Save credential
              </Button>
            </div>
          </form>

          {creds.length === 0 ? (
            <EmptyState
              compact
              icon={<KeyRound className="w-5 h-5" />}
              title="No credentials stored yet"
              description="Add an API key or token above to authenticate workflow nodes."
            />
          ) : (
            <div className="divide-y divide-border">
              {creds.map((cred) => (
                <div
                  key={cred.id}
                  className="px-6 py-3.5 min-h-[56px] flex items-center justify-between gap-4 hover:bg-hover transition-colors duration-fast"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[14px] font-medium text-text-primary truncate">
                        {cred.name}
                      </span>
                      <span className="px-2 py-0.5 rounded-sm bg-subtle text-text-secondary text-[12px] font-medium">
                        {cred.type.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="font-mono text-[12px] text-text-muted mt-0.5">
                      ref {cred.id.slice(0, 8)} · key v{cred.key_version} · ••••••••••
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      title="Copy reference ID"
                      aria-label={`Copy reference for ${cred.name}`}
                      onClick={() => void copyRef(cred.id)}
                      className="w-8 h-8 rounded-md flex items-center justify-center text-text-muted hover:bg-subtle hover:text-text-primary transition-colors duration-fast"
                    >
                      <Copy className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                    <div className="w-px h-5 bg-border mx-1" aria-hidden="true" />
                    <button
                      type="button"
                      title="Delete credential"
                      aria-label={`Delete ${cred.name}`}
                      onClick={() => setDeleteTarget(cred)}
                      className="w-8 h-8 rounded-md flex items-center justify-center text-text-muted hover:bg-danger-bg hover:text-danger-text transition-colors duration-fast"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Card 2: Workspace variables */}
        <section className="bg-surface border border-border rounded-lg overflow-hidden shadow-xs">
          <div className="px-6 py-5 border-b border-border">
            <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">
              Workspace variables
            </h2>
            <p className="text-[13px] text-text-muted mt-0.5">
              Reference inside any node expression with{' '}
              <code className="font-mono text-[12px] text-brand-700">{'{{ $vars.KEY }}'}</code>.
            </p>
          </div>

          <form
            onSubmit={onAddVar}
            className="px-6 py-5 bg-subtle border-b border-border grid grid-cols-1 md:grid-cols-12 gap-4 items-start"
          >
            <div className="md:col-span-4 space-y-1.5">
              <label
                htmlFor="var-key"
                className="block text-[14px] font-medium text-text-primary"
              >
                Key
              </label>
              <input
                id="var-key"
                type="text"
                required
                value={varKey}
                onChange={(e) => {
                  setVarKey(e.target.value);
                  if (varKeyError) setVarKeyError(null);
                }}
                placeholder="KEY_NAME"
                className={[
                  'w-full h-[38px] px-3 rounded-md border bg-surface font-mono text-[13px] placeholder:text-text-disabled focus:border-brand-500',
                  varKeyError ? 'border-danger-solid' : 'border-border-strong',
                ].join(' ')}
              />
              {varKeyError && (
                <p className="text-[12px] text-danger-text">{varKeyError}</p>
              )}
            </div>

            <div className="md:col-span-6 space-y-1.5">
              <label
                htmlFor="var-value"
                className="block text-[14px] font-medium text-text-primary"
              >
                Value
              </label>
              <input
                id="var-value"
                type="text"
                required
                value={varValue}
                onChange={(e) => setVarValue(e.target.value)}
                placeholder="Enter variable value"
                className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px] placeholder:text-text-disabled focus:border-brand-500"
              />
            </div>

            <div className="md:col-span-2 md:pt-[26px]">
              <Button
                type="submit"
                variant="secondary"
                loading={createVarMutation.isPending}
                icon={<Plus className="w-4 h-4" />}
                className="w-full"
              >
                Add variable
              </Button>
            </div>
          </form>

          {vars.length === 0 ? (
            <EmptyState
              compact
              icon={<KeyRound className="w-5 h-5" />}
              title="No variables yet"
              description="Define reusable values accessible across all workflows in this workspace."
            />
          ) : (
            <div className="divide-y divide-border">
              {vars.map((v) => (
                <div
                  key={v.id}
                  className="px-6 py-3 flex items-center justify-between gap-4 hover:bg-hover transition-colors duration-fast"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 flex-1 min-w-0 items-center">
                    <span className="sm:col-span-4 font-mono text-[13px] font-medium text-brand-700 truncate">
                      {v.key}
                    </span>
                    <span className="sm:col-span-8 text-[13px] text-text-secondary truncate">
                      {v.value}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteVarMutation.mutate(v.id)}
                    aria-label={`Delete ${v.key}`}
                    title="Delete variable"
                    className="w-8 h-8 rounded-md flex items-center justify-center text-text-muted hover:bg-danger-bg hover:text-danger-text transition-colors duration-fast shrink-0"
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Delete credential confirmation modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Delete "${deleteTarget?.name ?? ''}"?`}
        description="Workflows using it will fail until you add a new credential."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deleteCredMutation.isPending}
              onClick={() => deleteTarget && deleteCredMutation.mutate(deleteTarget.id)}
            >
              Delete credential
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-text-secondary">
          Encrypted credential secrets cannot be recovered once deleted.
        </p>
      </Modal>
    </AppShell>
  );
}
