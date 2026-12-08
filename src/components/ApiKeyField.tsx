import { useState } from 'react';
import { PROVIDERS, providerOf, type Provider } from '../lib/catalog';
import { useStore } from '../lib/store';

/** Enter, check and save the API key of one provider (Claude or Gemini). */
export function ApiKeyField({ provider, onSaved, saveLabel }: { provider: Provider; onSaved?: () => void; saveLabel: string }) {
  const settings = useStore((s) => s.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const info = PROVIDERS[provider];
  const saved = provider === 'gemini' ? settings.geminiKey : settings.apiKey;
  const [draft, setDraft] = useState(saved);
  const [state, setState] = useState<'idle' | 'checking' | 'saved'>('idle');
  const [error, setError] = useState('');
  const id = `api-key-${provider}`;

  const save = async () => {
    const key = draft.trim();
    if (!key) {
      setError('Paste your API key first.');
      return;
    }
    setState('checking');
    setError('');
    // Check against a model of this provider: the selected one, or the provider's default.
    const model = providerOf(settings.model) === provider ? settings.model : info.defaultModel;
    try {
      if (provider === 'gemini') {
        await (await import('../lib/ai/gemini')).verifyGeminiKey(key, model);
        updateSettings({ geminiKey: key });
      } else {
        await (await import('../lib/ai/client')).verifyApiKey(key, model);
        updateSettings({ apiKey: key });
      }
      setState('saved');
      onSaved?.();
    } catch (failure) {
      setState('idle');
      setError(failure instanceof Error ? failure.message : 'The key could not be checked.');
    }
  };

  return (
    <form
      className="stack-sm"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="field">
        <label htmlFor={id} className="sr-only">
          {info.name} API key
        </label>
        <input
          id={id}
          type="password"
          value={draft}
          placeholder={info.keyPlaceholder}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setDraft(e.target.value);
            setState('idle');
          }}
        />
        <p className="hint">
          Create a key in{' '}
          <a href={info.keyUrl} target="_blank" rel="noreferrer">
            {info.keySite}
          </a>
          . {provider === 'gemini' ? 'Billing may need to be set up on the Google Cloud project.' : 'It needs credit on the account.'}
        </p>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn primary wide" disabled={state === 'checking'}>
        {state === 'checking' ? 'Checking the key…' : state === 'saved' ? 'Key saved ✓' : saveLabel}
      </button>
    </form>
  );
}
