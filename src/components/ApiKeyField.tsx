import { useState } from 'react';
import { keyOf, PROVIDERS, type Provider } from '../lib/catalog';
import { useStore } from '../lib/store';

/** Enter, check and save the API key of one provider (Claude or Gemini). */
export function ApiKeyField({ provider, onSaved, saveLabel }: { provider: Provider; onSaved?: () => void; saveLabel: string }) {
  const saved = useStore((s) => keyOf(s.settings, provider));
  const saveApiKey = useStore((s) => s.saveApiKey);
  const info = PROVIDERS[provider];
  const [draft, setDraft] = useState(saved);
  const [state, setState] = useState<'idle' | 'checking' | 'saved'>('idle');
  const [error, setError] = useState('');
  const id = `api-key-${provider}`;

  const save = async () => {
    setState('checking');
    setError('');
    try {
      await saveApiKey(provider, draft);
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
