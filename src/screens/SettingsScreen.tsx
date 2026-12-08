import { ApiKeyField } from '../components/ApiKeyField';
import { ConfirmButton, Icon, InterestPicker, Screen } from '../components/parts';
import { ProviderSwitch } from '../components/ProviderSwitch';
import { MODELS, PROVIDERS, providerOf } from '../lib/catalog';
import { useStore } from '../lib/store';
import { go } from '../router';

export function SettingsScreen() {
  const settings = useStore((s) => s.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const eraseEverything = useStore((s) => s.eraseEverything);
  const provider = providerOf(settings.model);

  return (
    <Screen className="settings">
      <h1 className="p-title settings-title">Settings</h1>

      <section className="group">
        <h2 className="group-title">Who writes your stories</h2>
        <ProviderSwitch />
        <div className="card">
          <span className="overline">{PROVIDERS[provider].name} API key</span>
          {/* Keyed by provider so the field starts from that provider's saved key. */}
          <ApiKeyField key={provider} provider={provider} saveLabel="Check and save" />
        </div>
      </section>

      <section className="group">
        <h2 className="group-title">
          Model
        </h2>
        <div className="card list" role="radiogroup" aria-label="Model">
          {MODELS.filter((model) => model.provider === provider).map((model) => (
            <label key={model.id} className={`list-row radio${settings.model === model.id ? ' on' : ''}`}>
              <input type="radio" name="model" checked={settings.model === model.id} onChange={() => updateSettings({ model: model.id })} />
              <span className="list-text">
                <strong>{model.label}</strong>
                <span className="muted small">{model.blurb}</span>
              </span>
              <span className="radio-dot" aria-hidden="true" />
            </label>
          ))}
        </div>
      </section>

      <section className="group">
        <h2 className="group-title">
          Your interests
        </h2>
        <div className="card">
          <InterestPicker value={settings.interests} onChange={(interests) => updateSettings({ interests })} />
        </div>
      </section>

      <section className="group">
        <h2 className="group-title">
          About
        </h2>
        <div className="card list">
          <details className="list-row disclosure">
            <summary>
              <Icon name="shield" />
              <span className="list-text">
                <strong>How reliable are the stories?</strong>
              </span>
              <Icon name="more" />
            </summary>
            <div className="disclosure-body">
              <p>
                Each story is written by the model you picked (Claude or Gemini), then proofread by a second, independent pass. Every word translation is written by a
                third pass and checked by a fourth. Anything the checkers couldn't verify is marked in the story.
              </p>
              <p>
                That catches most mistakes, not all of them, and smaller languages are harder than widely spoken ones. Hold any word
                to open it in the dictionary.
              </p>
            </div>
          </details>
          <details className="list-row disclosure">
            <summary>
              <Icon name="phone" />
              <span className="list-text">
                <strong>Using it on other devices</strong>
              </span>
              <Icon name="more" />
            </summary>
            <div className="disclosure-body">
              <p>
                Your library lives on this device only. There's no account and no sync. Stories you've already made can be read
                offline.
              </p>
            </div>
          </details>
        </div>
      </section>

      <section className="group">
        <h2 className="group-title danger-title">
          Erase everything
        </h2>
        <div className="card">
          <p className="muted small">Deletes all shelves, stories, interests and the API keys from this device.</p>
          <ConfirmButton
            label="Erase everything on this device"
            confirmLabel="Yes, erase everything"
            className="btn danger-outline"
            onConfirm={() => {
              void eraseEverything().then(() => go({ name: 'home' }));
            }}
          />
        </div>
      </section>
    </Screen>
  );
}
