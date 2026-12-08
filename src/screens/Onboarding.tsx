import { useState } from 'react';
import { ApiKeyField } from '../components/ApiKeyField';
import { Icon, InterestPicker, Screen, ShelfForm } from '../components/parts';
import { ProviderSwitch } from '../components/ProviderSwitch';
import { PROVIDERS, providerOf } from '../lib/catalog';
import { useStore } from '../lib/store';
import { go } from '../router';

const STEPS = ['Welcome', 'Interests', 'API key', 'First shelf'];

/** A fanned stack of book covers with a sample word card. */
function WelcomeArt() {
  return (
    <div className="welcome-art" aria-hidden="true">
      <span className="fan lvl-a1 pat-0">
        <span className="cover-emblem">☕</span>Kaffihúsið
      </span>
      <span className="fan lvl-b1 pat-2">
        <span className="cover-emblem">🗼</span>Le phare
      </span>
      <span className="fan lvl-c2 pat-1">
        <span className="cover-emblem">🚂</span>Der Zug
      </span>
      <span className="word-bubble">
        <span className="wb-word">phare</span>
        <span className="wb-gloss">lighthouse</span>
      </span>
    </div>
  );
}

export function Onboarding() {
  const settings = useStore((s) => s.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const createShelf = useStore((s) => s.createShelf);
  const [step, setStep] = useState(0);
  const provider = PROVIDERS[providerOf(settings.model)];

  return (
    <Screen className="onboarding">
      <header className="ob-top">
        {step > 0 ? (
          <button type="button" className="round-btn" onClick={() => setStep(step - 1)} aria-label="Back">
            <Icon name="back" />
          </button>
        ) : (
          <span />
        )}
        <ol className="dots" aria-label="Setup">
          {STEPS.map((label, i) => (
            <li key={label} className={i === step ? 'now' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
              <span className="sr-only">{label}</span>
            </li>
          ))}
        </ol>
        <span />
      </header>

      {step === 0 && (
        <section className="ob-step welcome">
          <WelcomeArt />
          <h1>
            Learn a language{' '}
            <br />
            one story at a time
          </h1>
          <p className="lede">Short stories written for your level. Tap any word to see what it means.</p>
          <button type="button" className="btn primary wide big" onClick={() => setStep(1)}>
            Get started <Icon name="arrow" />
          </button>
        </section>
      )}

      {step === 1 && (
        <section className="ob-step">
          <h1>What do you like reading about?</h1>
          <p className="muted">Pick a few and some of your stories will be built around them.</p>
          <InterestPicker value={settings.interests} onChange={(interests) => updateSettings({ interests })} />
          <div className="ob-actions">
            <button type="button" className="btn primary wide big" onClick={() => setStep(2)}>
              {settings.interests.length > 0 ? 'Continue' : 'Skip for now'} <Icon name="arrow" />
            </button>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="ob-step">
          <h1>Connect an AI</h1>
          <p className="muted">
            Claude or Gemini writes and checks your stories with your own API key. It stays on this device and is only sent to{' '}
            {provider.company}.
          </p>
          <ProviderSwitch />
          <ApiKeyField key={provider.id} provider={provider.id} onSaved={() => setStep(3)} saveLabel="Check key and continue" />
          <button type="button" className="btn ghost wide" onClick={() => setStep(3)}>
            I'll add it later
          </button>
        </section>
      )}

      {step === 3 && (
        <section className="ob-step">
          <h1>Which language?</h1>
          <p className="muted">We'll start your shelf with three short stories.</p>
          <ShelfForm
            submitLabel="Create my shelf"
            onSubmit={(target, native, level) => {
              const shelf = createShelf(target, native, level);
              updateSettings({ onboarded: true });
              go({ name: 'shelf', id: shelf.id });
            }}
          />
        </section>
      )}
    </Screen>
  );
}
