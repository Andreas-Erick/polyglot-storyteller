import { PROVIDERS, providerOf, type Provider } from '../lib/catalog';
import { useStore } from '../lib/store';

/**
 * Claude or Gemini. The provider is whichever runs the selected model, so switching selects that provider's
 * recommended model.
 */
export function ProviderSwitch() {
  const model = useStore((s) => s.settings.model);
  const updateSettings = useStore((s) => s.updateSettings);
  const current = providerOf(model);
  return (
    <div className="p-seg provider-switch" role="radiogroup" aria-label="AI provider">
      {(Object.keys(PROVIDERS) as Provider[]).map((id) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={current === id}
          className={current === id ? 'on' : ''}
          onClick={() => current !== id && updateSettings({ model: PROVIDERS[id].defaultModel })}
        >
          {PROVIDERS[id].name}
        </button>
      ))}
    </div>
  );
}
