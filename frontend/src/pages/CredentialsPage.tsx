import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { useAuthStore } from '../store/authStore';
import type { CredentialRecord } from '../types';

export function CredentialsPage() {
  const queryClient = useQueryClient();
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);

  const [credName, setCredName] = useState('');
  const [credType, setCredType] = useState<CredentialRecord['type']>('api_key');
  const [secretValue, setSecretValue] = useState('');
  const [varKey, setVarKey] = useState('');
  const [varValue, setVarValue] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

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
      setFeedback({ tone: 'ok', text: 'Credential encrypted and stored.' });
      queryClient.invalidateQueries({ queryKey: ['credentials', activeWorkspaceId] });
    },
    onError: (err) =>
      setFeedback({ tone: 'err', text: err instanceof ApiError ? err.message : 'Failed to store credential' }),
  });

  const deleteCredMutation = useMutation({
    mutationFn: (id: string) => api.deleteCredential(activeWorkspaceId!, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['credentials', activeWorkspaceId] }),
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
      setFeedback({ tone: 'ok', text: 'Workspace variable saved.' });
      queryClient.invalidateQueries({ queryKey: ['variables', activeWorkspaceId] });
    },
    onError: (err) =>
      setFeedback({ tone: 'err', text: err instanceof ApiError ? err.message : 'Failed to save variable' }),
  });

  const deleteVarMutation = useMutation({
    mutationFn: (id: string) => api.deleteVariable(activeWorkspaceId!, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['variables', activeWorkspaceId] }),
  });

  function onAddCred(e: FormEvent) {
    e.preventDefault();
    if (!credName.trim() || !secretValue.trim()) return;
    createCredMutation.mutate();
  }

  function onAddVar(e: FormEvent) {
    e.preventDefault();
    if (!varKey.trim()) return;
    createVarMutation.mutate();
  }

  return (
    <AppShell title="Credentials & Variables" statusLabel="Encrypted at Rest" statusTone="success">
      {feedback && (
        <div
          className={`rounded border px-4 py-2.5 text-sm ${
            feedback.tone === 'ok'
              ? 'border-success/30 bg-success-container text-on-success-container'
              : 'border-error/30 bg-error-container text-on-error-container'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Credentials Vault */}
      <section className="bg-surface-lowest border border-surface-container rounded-md overflow-hidden">
        <div className="px-6 py-4 border-b border-surface-container flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-primary" />
            <div>
              <h2 className="font-headline text-[16px] font-semibold text-on-surface">
                Encrypted Credential Vault
              </h2>
              <p className="text-xs text-on-surface-variant">
                Payloads are Fernet-encrypted before storage and never returned to the browser.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={onAddCred} className="px-6 py-4 bg-surface-low border-b border-surface-container grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            required
            value={credName}
            onChange={(e) => setCredName(e.target.value)}
            placeholder="Credential name (e.g. Stripe Live)"
            className="md:col-span-4 h-9 px-3 rounded border border-outline-variant bg-surface-lowest text-sm focus:outline-none focus:border-primary"
          />
          <select
            value={credType}
            onChange={(e) => setCredType(e.target.value as CredentialRecord['type'])}
            className="md:col-span-2 h-9 px-2.5 rounded border border-outline-variant bg-surface-lowest text-sm focus:outline-none focus:border-primary"
          >
            <option value="api_key">API Key</option>
            <option value="bearer">Bearer Token</option>
            <option value="basic">Basic Auth</option>
            <option value="oauth2">OAuth 2.0</option>
            <option value="database">Database</option>
            <option value="custom">Custom</option>
          </select>
          <input
            type="password"
            required
            value={secretValue}
            onChange={(e) => setSecretValue(e.target.value)}
            placeholder="Secret value / token"
            className="md:col-span-4 h-9 px-3 rounded border border-outline-variant bg-surface-lowest font-mono text-xs focus:outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={createCredMutation.isPending}
            className="md:col-span-2 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-container"
          >
            <Plus className="w-4 h-4" />
            Save
          </button>
        </form>

        <div className="divide-y divide-surface-container">
          {(credsQuery.data ?? []).length === 0 ? (
            <div className="p-8 text-center text-sm text-outline">
              <KeyRound className="w-5 h-5 mx-auto mb-1.5 text-outline" />
              No credentials stored yet.
            </div>
          ) : (
            (credsQuery.data ?? []).map((cred) => (
              <div key={cred.id} className="px-6 py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm text-on-surface">{cred.name}</span>
                    <span className="px-2 py-0.5 rounded-full bg-surface-container font-mono text-[11px] text-on-surface-variant">
                      {cred.type}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-outline mt-0.5">
                    ref: {cred.id.slice(0, 8)} · key {cred.key_version} · secret ••••••••
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteCredMutation.mutate(cred.id)}
                  aria-label={`Delete ${cred.name}`}
                  className="w-8 h-8 rounded flex items-center justify-center text-on-surface-variant hover:bg-error-container hover:text-error"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Workspace Variables */}
      <section className="bg-surface-lowest border border-surface-container rounded-md overflow-hidden">
        <div className="px-6 py-4 border-b border-surface-container">
          <h2 className="font-headline text-[16px] font-semibold text-on-surface">
            Workspace Variables
          </h2>
          <p className="text-xs text-on-surface-variant">
            Reference inside any node expression with{' '}
            <code className="font-mono text-primary">{'{{ $vars.KEY }}'}</code>.
          </p>
        </div>

        <form onSubmit={onAddVar} className="px-6 py-4 bg-surface-low border-b border-surface-container grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            required
            value={varKey}
            onChange={(e) => setVarKey(e.target.value)}
            placeholder="KEY_NAME"
            className="md:col-span-4 h-9 px-3 rounded border border-outline-variant bg-surface-lowest font-mono text-xs focus:outline-none focus:border-primary"
          />
          <input
            type="text"
            required
            value={varValue}
            onChange={(e) => setVarValue(e.target.value)}
            placeholder="Value"
            className="md:col-span-6 h-9 px-3 rounded border border-outline-variant bg-surface-lowest font-mono text-xs focus:outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={createVarMutation.isPending}
            className="md:col-span-2 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-container"
          >
            <Plus className="w-4 h-4" />
            Add Var
          </button>
        </form>

        <div className="divide-y divide-surface-container">
          {(varsQuery.data ?? []).map((v) => (
            <div key={v.id} className="px-6 py-3 flex items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0 font-mono text-xs">
                <span className="font-medium text-primary">{v.key}</span>
                <span className="text-on-surface-variant truncate">{v.value}</span>
              </div>
              <button
                type="button"
                onClick={() => deleteVarMutation.mutate(v.id)}
                aria-label={`Delete ${v.key}`}
                className="w-8 h-8 rounded flex items-center justify-center text-on-surface-variant hover:bg-error-container hover:text-error"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </section>
    </AppShell>
  );
}
