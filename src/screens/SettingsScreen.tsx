import { ApiKeyField } from '../components/ApiKeyField';
import { ConfirmButton, Icon, InterestPicker, Screen } from '../components/parts';
import { ProviderSwitch } from '../components/ProviderSwitch';
import { useState } from 'react';
import { PROVIDER_API } from '../lib/ai/providers';
import { keyOf, modelChoices, PROVIDERS, providerOf, type Provider } from '../lib/catalog';
import { useStore } from '../lib/store';
import { go } from '../router';

function ModelRow({ id, label, blurb, gone = false }: { id: string; label: string; blurb: string; gone?: boolean }) {
  const selected = useStore((s) => s.settings.model === id);
  const updateSettings = useStore((s) => s.updateSettings);
  return (
    <label className={`list-row radio${selected ? ' on' : ''}${gone ? ' gone' : ''}`}>
      <input type="radio" name="model" checked={selected} disabled={gone && !selected} onChange={() => updateSettings({ model: id })} />
      <span className="list-text">
        <strong>{label}</strong>
        <span className="muted small">
          {gone ? (selected ? 'No longer offered by the provider. Pick another model.' : 'No longer offered by the provider.') : blurb}
        </span>
      </span>
      <span className="radio-dot" aria-hidden="true" />
    </label>
  );
}

/** Asks the provider which models the saved key can use now, so new models can be picked and retired ones are marked. */
function RefreshModels({ provider }: { provider: Provider }) {
  const settings = useStore((s) => s.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const [state, setState] = useState<{ busy: boolean; message: string; error: boolean }>({ busy: false, message: '', error: false });
  const key = keyOf(settings, provider);
  const name = PROVIDERS[provider].name;

  const refresh = async () => {
    setState({ busy: true, message: '', error: false });
    try {
      const before = new Set(modelChoices(provider, settings.remoteModels[provider]).map((m) => m.id));
      const remote = await PROVIDER_API[provider].listModels(key);
      if (remote.length === 0) throw new Error(`${name} reported no models for this key.`);
      // Read the settings again: they may have changed while the request was out.
      const latest = useStore.getState().settings;
      updateSettings({ remoteModels: { ...latest.remoteModels, [provider]: remote } });
      const after = modelChoices(provider, remote);
      const added = after.filter((m) => !before.has(m.id)).length;
      const gone = after.filter((m) => m.status === 'gone').length;
      const parts = [added ? `${added} new` : 'no new models', gone ? `${gone} no longer offered` : ''].filter(Boolean);
      setState({ busy: false, message: `Up to date: ${parts.join(', ')}.`, error: false });
    } catch (failure) {
      setState({ busy: false, message: failure instanceof Error ? failure.message : 'The list could not be loaded.', error: true });
    }
  };

  return (
    <div className="refresh-models">
      <button type="button" className="btn small" onClick={() => void refresh()} disabled={!key || state.busy}>
        <Icon name="refresh" size={17} />
        {state.busy ? 'Checking…' : 'Refresh list'}
      </button>
      {!key && <span className="hint">Add a {name} key first.</span>}
      {state.message && (
        <span className={state.error ? 'error small' : 'hint'} role="status">
          {state.message}
        </span>
      )}
    </div>
  );
}

export function SettingsScreen() {
  const settings = useStore((s) => s.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const eraseEverything = useStore((s) => s.eraseEverything);
  const provider = providerOf(settings.model);
  const choices = modelChoices(provider, settings.remoteModels[provider]);
  const listed = choices.filter((m) => m.status !== 'new');
  const extra = choices.filter((m) => m.status === 'new');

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
        <div className="group-head">
          <h2 className="group-title">Model</h2>
          <RefreshModels key={provider} provider={provider} />
        </div>
        <div className="card list" role="radiogroup" aria-label="Model">
          {listed.map((model) => (
            <ModelRow key={model.id} id={model.id} label={model.label} blurb={model.blurb} gone={model.status === 'gone'} />
          ))}
        </div>
        {extra.length > 0 && (
          <>
            <span className="overline">Also available</span>
            <div className="card list" role="radiogroup" aria-label="More models">
              {extra.map((model) => (
                <ModelRow key={model.id} id={model.id} label={model.label} blurb={model.blurb} />
              ))}
            </div>
          </>
        )}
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
