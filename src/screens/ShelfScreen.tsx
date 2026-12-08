import { useState } from 'react';
import { ConfirmButton, Cover, Icon, LevelPills, Sheet, StageMeter } from '../components/parts';
import { LENGTH_INFO, LEVEL_INFO, nextLevel, pick, activeKey, PROVIDERS, providerOf } from '../lib/catalog';
import { lang } from '../lib/languages';
import { isInProgress, isUnread, shelfSummary } from '../lib/status';
import { useStore } from '../lib/store';
import type { Story, TopicSpec } from '../lib/types';
import { go, href } from '../router';

type Filter = 'all' | 'new' | 'read';

function StoryRow(props: { story: Story; shelfLevel: Story['level']; targetCode: string; nativeCode: string; hasKey: boolean }) {
  const { story, targetCode, nativeCode, hasKey } = props;
  const resumeStory = useStore((s) => s.resumeStory);
  const deleteStory = useStore((s) => s.deleteStory);
  const busy = isInProgress(story);
  const ready = story.status === 'ready';
  const failed = story.status === 'failed';

  const body = (
    <>
      <Cover story={story} size="sm" />
      <div className="p-item-main">
        <span className="p-item-title" lang={story.title ? targetCode : undefined}>
          {story.title || story.topicLabel}
        </span>
        {story.summary && (
          <p className="p-item-summary" lang={nativeCode}>
            {story.summary}
          </p>
        )}
        <span className="p-chips">
          {ready && (story.readAt ? <span className="p-chip">Read</span> : <span className="p-chip new">New</span>)}
          {failed && <span className="p-chip stopped">Stopped</span>}
          <span className="p-chip">{LENGTH_INFO[story.length].label}</span>
          {/* Only worth saying when it differs from the shelf's level. */}
          {story.level !== props.shelfLevel && <span className="p-chip">{story.level}</span>}
        </span>
        {busy && <StageMeter story={story} />}
        {/* Without a key every story stops for the same reason; the shelf says it once above the list. */}
        {failed && hasKey && <p className="p-item-error">{story.error ?? 'Something went wrong.'}</p>}
        {!ready && (
          <div className="p-item-actions">
            {failed && (
              <button type="button" className="btn small" onClick={() => resumeStory(story.id)}>
                Try again
              </button>
            )}
            <ConfirmButton label={busy ? 'Cancel' : 'Delete'} confirmLabel={busy ? 'Cancel story' : 'Delete'} onConfirm={() => deleteStory(story.id)} />
          </div>
        )}
      </div>
      {ready && (
        <span className="p-item-go" aria-hidden="true">
          <Icon name="more" size={18} />
        </span>
      )}
    </>
  );

  return (
    <li className={`p-item${isUnread(story) ? ' unread' : ''}`}>
      {ready ? (
        <a className="p-item-row" href={href({ name: 'read', id: story.id })}>
          {body}
        </a>
      ) : (
        <div className="p-item-row">{body}</div>
      )}
    </li>
  );
}

export function ShelfScreen({ shelfId }: { shelfId: string }) {
  const shelves = useStore((s) => s.shelves);
  const shelf = shelves.find((x) => x.id === shelfId);
  const stories = useStore((s) => s.stories);
  const interests = useStore((s) => s.settings.interests);
  const hasKey = useStore((s) => Boolean(activeKey(s.settings)));
  const providerName = useStore((s) => PROVIDERS[providerOf(s.settings.model)].name);
  const requestStory = useStore((s) => s.requestStory);
  const setShelfLevel = useStore((s) => s.setShelfLevel);
  const deleteShelf = useStore((s) => s.deleteShelf);
  const [filter, setFilter] = useState<Filter>('all');
  const [options, setOptions] = useState(false);

  if (!shelf) {
    return (
      <div className="p-screen">
        <div className="p-empty">
          <h2>This shelf no longer exists</h2>
          <a className="btn accent" href={href({ name: 'home' })}>
            Back to the library
          </a>
        </div>
      </div>
    );
  }

  const target = lang(shelf.targetLang);
  const native = lang(shelf.nativeLang);
  const { stories: list, unread, read } = shelfSummary(stories, shelf.id);
  const shown = filter === 'new' ? list.filter(isUnread) : filter === 'read' ? list.filter((s) => s.readAt) : list;
  const up = nextLevel(shelf.level);
  const tryNext = () => {
    if (!up) return;
    const topic: TopicSpec = interests.length > 0 ? { kind: 'interest', text: pick(interests) } : { kind: 'surprise' };
    requestStory(shelf.id, { level: up, length: 'short', topic });
  };
  const tabs: { id: Filter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: list.length },
    { id: 'new', label: 'New', count: unread },
    { id: 'read', label: 'Read', count: read },
  ];

  return (
    <div className="p-screen p-shelf-screen">
      <header className="p-top">
        <a className="p-round" href={href({ name: 'home' })} aria-label="Back to the library">
          <Icon name="back" />
        </a>
        <button type="button" className="p-round" onClick={() => setOptions(true)} aria-label="Shelf options">
          <Icon name="dots" />
        </button>
      </header>

      <p className="p-kicker">
        {target.name} → {native.name}
      </p>
      <h1 className="p-title big" lang={target.code}>
        {target.native}
      </h1>

      <div className="p-level">
        <span className="p-label">
          Your level <b>{LEVEL_INFO[shelf.level].name}</b>
        </span>
        <LevelPills name="shelf-level" value={shelf.level} onChange={(l) => setShelfLevel(shelf.id, l)} />
        {up && (
          <button type="button" className="p-link" onClick={tryNext}>
            <Icon name="sparkle" size={17} /> Try one short {up} story
          </button>
        )}
      </div>

      {!hasKey && list.some((s) => s.status === 'failed') && (
        <a className="p-notice" href={href({ name: 'settings' })}>
          <Icon name="key" />
          <span>
            <strong>Add your {providerName} API key</strong>
            <span>Then tap Try again on each story.</span>
          </span>
          <Icon name="more" size={18} />
        </a>
      )}

      <div className="p-seg" role="tablist" aria-label="Show">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={filter === t.id} className={filter === t.id ? 'on' : ''} onClick={() => setFilter(t.id)}>
            {t.label}
            <span className="p-seg-count">{t.count}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="p-none">{filter === 'new' ? 'Nothing new right now. Tap New story below.' : filter === 'read' ? 'Stories you finish show up here.' : 'No stories yet. Tap New story below.'}</p>
      ) : (
        <ul className="p-list">
          {shown.map((story) => (
            <StoryRow key={story.id} story={story} shelfLevel={shelf.level} targetCode={target.code} nativeCode={native.code} hasKey={hasKey} />
          ))}
        </ul>
      )}

      {options && (
        <Sheet title={target.native} onClose={() => setOptions(false)}>
          <p className="muted">
            {target.name} → {native.name} · {list.length} {list.length === 1 ? 'story' : 'stories'}
          </p>
          <ConfirmButton
            className="btn danger-outline wide"
            label="Delete this shelf"
            confirmLabel="Delete shelf and all its stories"
            onConfirm={() => {
              setOptions(false);
              deleteShelf(shelf.id);
              go({ name: 'home' });
            }}
          />
        </Sheet>
      )}
    </div>
  );
}
