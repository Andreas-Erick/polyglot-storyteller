import { useState } from 'react';
import { Icon, LevelPills, Sheet, type IconName } from '../components/parts';
import { LENGTH_INFO, LEVEL_INFO, PRESET_TOPICS, pick } from '../lib/catalog';
import { useStore } from '../lib/store';
import { LENGTHS, type Level, type Shelf, type StoryLength, type TopicSpec } from '../lib/types';
import { href } from '../router';

/** The new-story sheet: topic, length and level for one shelf. */
type Source = 'preset' | 'interest' | 'custom' | 'surprise';

const SOURCES: { id: Source; label: string; icon: IconName }[] = [
  { id: 'preset', label: 'Topics', icon: 'book' },
  { id: 'interest', label: 'My interests', icon: 'heart' },
  { id: 'custom', label: 'My idea', icon: 'pen' },
  { id: 'surprise', label: 'Surprise me', icon: 'shuffle' },
];

const TOPIC_EMOJI: Record<string, string> = {
  meeting: '👋',
  everyday: '☕',
  food: '🥐',
  travel: '🧳',
  family: '🏡',
  work: '🎒',
  city: '🚋',
  nature: '🌦️',
  animals: '🦊',
  mystery: '🔍',
  humor: '🙃',
  folktale: '🧚',
  scifi: '🚀',
  love: '💌',
  holiday: '🎉',
  history: '🏛️',
};

export function Composer({ shelf, onDone }: { shelf: Shelf; onDone: () => void }) {
  const interests = useStore((s) => s.settings.interests);
  const requestStory = useStore((s) => s.requestStory);
  const [source, setSource] = useState<Source>('preset');
  const [presetId, setPresetId] = useState(PRESET_TOPICS[1].id);
  const [interest, setInterest] = useState('');
  const [idea, setIdea] = useState('');
  const [length, setLength] = useState<StoryLength>('normal');
  const [level, setLevel] = useState<Level>(shelf.level);

  const topic = (): TopicSpec | null => {
    switch (source) {
      case 'preset':
        return { kind: 'preset', id: presetId };
      case 'interest':
        if (interests.length === 0) return null;
        return { kind: 'interest', text: interest || pick(interests) };
      case 'custom':
        return idea.trim() ? { kind: 'custom', text: idea.trim() } : null;
      case 'surprise':
        return { kind: 'surprise' };
    }
  };
  const chosen = topic();
  const submit = () => {
    if (!chosen) return;
    requestStory(shelf.id, { level, length, topic: chosen });
    onDone();
  };

  return (
    <Sheet
      title="New story"
      onClose={onDone}
      footer={
        <button type="button" className="btn primary wide" disabled={!chosen} onClick={submit}>
          <Icon name="sparkle" /> Write my story
        </button>
      }
    >
      <div className="stack-sm">
        <span className="overline">What's it about?</span>
        <div className="source-tabs" role="radiogroup" aria-label="Topic source">
          {SOURCES.map((s) => (
            <label key={s.id} className={source === s.id ? 'on' : ''}>
              <input type="radio" name="source" checked={source === s.id} onChange={() => setSource(s.id)} />
              <Icon name={s.icon} size={22} />
              {s.label}
            </label>
          ))}
        </div>

        {source === 'preset' && (
          <div className="topic-grid" role="radiogroup" aria-label="Topic">
            {PRESET_TOPICS.map((t) => (
              <label key={t.id} className={`topic${presetId === t.id ? ' on' : ''}`}>
                <input type="radio" name="preset" checked={presetId === t.id} onChange={() => setPresetId(t.id)} />
                <span className="topic-emoji" aria-hidden="true">
                  {TOPIC_EMOJI[t.id] ?? '📖'}
                </span>
                {t.label}
              </label>
            ))}
          </div>
        )}

        {source === 'interest' &&
          (interests.length === 0 ? (
            <div className="soft-box">
              You haven't picked any interests yet. <a href={href({ name: 'settings' })}>Add some in Settings.</a>
            </div>
          ) : (
            <div className="tags" role="radiogroup" aria-label="Interest">
              <label className={`tag${interest === '' ? ' on' : ''}`}>
                <input type="radio" name="interest" checked={interest === ''} onChange={() => setInterest('')} />
                Any of them
              </label>
              {interests.map((item) => (
                <label key={item} className={`tag${interest === item ? ' on' : ''}`}>
                  <input type="radio" name="interest" checked={interest === item} onChange={() => setInterest(item)} />
                  {item}
                </label>
              ))}
            </div>
          ))}

        {source === 'custom' && (
          <textarea
            value={idea}
            maxLength={200}
            rows={3}
            placeholder="A lighthouse keeper who is afraid of the sea…"
            aria-label="Your story idea"
            onChange={(e) => setIdea(e.target.value)}
          />
        )}

        {source === 'surprise' && (
          <div className="soft-box surprise">
            <span aria-hidden="true">🎲</span>
            The writer picks a premise you wouldn't expect.
          </div>
        )}
      </div>

      <div className="stack-sm">
        <span className="overline">Length</span>
        <div className="length-row" role="radiogroup" aria-label="Length">
          {LENGTHS.map((l, i) => (
            <label key={l} className={length === l ? 'on' : ''}>
              <input type="radio" name="length" checked={length === l} onChange={() => setLength(l)} />
              <span className="length-bars" aria-hidden="true">
                {[0, 1, 2, 3].map((b) => (
                  <span key={b} className={b <= i ? 'fill' : ''} />
                ))}
              </span>
              <strong>{LENGTH_INFO[l].label}</strong>
              <small>{LENGTH_INFO[l].hint.replace('about ', '~')}</small>
            </label>
          ))}
        </div>
      </div>

      <div className="stack-sm">
        <span className="overline split">
          Level <span className="overline-aside">{LEVEL_INFO[level].name}</span>
        </span>
        <LevelPills name="story-level" value={level} onChange={setLevel} mark={shelf.level} />
      </div>
    </Sheet>
  );
}
