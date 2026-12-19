import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { AgentModelProvider, AgentOrchestrationMode } from '../../types';

interface NewAgentModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    description: string;
    orchestration_mode: AgentOrchestrationMode;
    model_provider: AgentModelProvider;
    model_name: string;
    temperature: number;
    system_instructions: string;
  }) => void;
  submitting?: boolean;
}

const DEFAULT_MODELS: Record<AgentModelProvider, string> = {
  demo: 'relayflow-demo-v1',
  openai: 'gpt-4o-mini',
  gemini: 'gemini-2.5-flash',
  claude: 'claude-3-5-sonnet-latest',
  ollama: 'llama3.2',
};

export function NewAgentModal({ open, onClose, onSubmit, submitting }: NewAgentModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [mode, setMode] = useState<AgentOrchestrationMode>('generative');
  const [provider, setProvider] = useState<AgentModelProvider>('demo');
  const [temperature, setTemperature] = useState(0.3);
  const [instructions, setInstructions] = useState(
    'You are a concise, helpful AI assistant inside RelayFlow.',
  );

  if (!open) return null;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    onSubmit({
      name: name.trim(),
      description: description.trim(),
      orchestration_mode: mode,
      model_provider: provider,
      model_name: DEFAULT_MODELS[provider],
      temperature,
      system_instructions: instructions,
    });
  }

  return (
    <div className="fixed inset-0 z-50 bg-on-surface/40 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-surface-lowest border border-surface-container rounded-md shadow-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-surface-container flex items-center justify-between">
          <h2 className="font-headline text-[18px] font-semibold text-on-surface">
            Create New Agent
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded flex items-center justify-center text-on-surface-variant hover:bg-surface-low"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium text-on-surface-variant">Agent Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enterprise Support Concierge"
              className="w-full h-10 px-3 rounded border border-outline-variant bg-surface text-sm focus:outline-none focus:border-primary"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-on-surface-variant">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Answers customer questions using the billing knowledge base"
              className="w-full h-10 px-3 rounded border border-outline-variant bg-surface text-sm focus:outline-none focus:border-primary"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-on-surface-variant">
                Orchestration Mode
              </label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as AgentOrchestrationMode)}
                className="w-full h-10 px-3 rounded border border-outline-variant bg-surface text-sm focus:outline-none focus:border-primary"
              >
                <option value="generative">Generative (ReAct)</option>
                <option value="classic">Classic (Topics)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-on-surface-variant">Model Provider</label>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as AgentModelProvider)}
                className="w-full h-10 px-3 rounded border border-outline-variant bg-surface text-sm focus:outline-none focus:border-primary"
              >
                <option value="demo">Demo (Offline)</option>
                <option value="openai">OpenAI</option>
                <option value="gemini">Google Gemini</option>
                <option value="claude">Anthropic Claude</option>
                <option value="ollama">Ollama (Local)</option>
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs font-medium text-on-surface-variant">
              <label>Temperature</label>
              <span className="font-mono tabular-nums">{temperature.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.1}
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
              className="w-full accent-primary"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-on-surface-variant">
              System Instructions
            </label>
            <textarea
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="w-full p-2.5 rounded border border-outline-variant bg-surface text-xs font-mono focus:outline-none focus:border-primary"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded border border-outline-variant bg-surface-lowest text-sm font-medium text-on-surface hover:bg-surface-low"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 px-4 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-container disabled:opacity-60"
            >
              {submitting ? 'Creating…' : 'Create Agent'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
