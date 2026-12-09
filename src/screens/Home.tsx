import { Cover, Icon } from '../components/parts';
import { LENGTH_INFO, activeKey, PROVIDERS, providerOf } from '../lib/catalog';
import { lang } from '../lib/languages';
import { isInProgress, nextToRead, READING_INFO, readingOf, shelfSummary, stageShort } from '../lib/status';
import { useStore } from '../lib/store';
import { streakOf } from '../lib/streak';
import type { Shelf, Story } from '../lib/types';
import { href } from '../router';
import { useAppActions } from '../components/AppShell';

/** What a book in a rail says under its cover. */
function bookMeta(story: Story): { text: string; tone: 'new' | 'muted' | 'busy' | 'stopped' | 'completed' } {
  if (story.status === 'ready') {
    const reading = readingOf(story);
    return { text: READING_INFO[reading].label, tone: reading === 'read' ? 'muted' : reading };
  }
  if (story.status === 'failed') return { text: 'Stopped', tone: 'stopped' };
  return { text: stageShort(story), tone: 'busy' };
}

function ShelfRail({ shelf }: { shelf: Shelf }) {
  const stories = useStore((s) => s.stories);
  const { newStory } = useAppActions();
  const { stories: list, unread } = shelfSummary(stories, shelf.id);
  const target = lang(shelf.targetLang);

  return (
    <section className="p-shelf" aria-labelledby={`rail-${shelf.id}`}>
      <a className="p-sec" href={href({ name: 'shelf', id: shelf.id })}>
        <h2 id={`rail-${shelf.id}`} lang={target.code}>
          {target.native}
        </h2>
        <span className="p-sec-meta">
          {shelf.level}
          {unread > 0 && <span className="p-dot">{unread} new</span>}
        </span>
        <span className="p-sec-more">
          See all <Icon name="more" size={16} />
        </span>
      </a>
      <div className="p-rail" lang={target.code}>
        {list.map((story) => {
          const meta = bookMeta(story);
          return (
            <a key={story.id} className="p-book" href={href(story.status === 'ready' ? { name: 'read', id: story.id } : { name: 'shelf', id: shelf.id })}>
              <Cover story={story} lang={target.code} showState={false} />
              <span className={`p-book-meta ${meta.tone}`}>{meta.text}</span>
            </a>
          );
        })}
        <button type="button" className="p-book p-book-add" onClick={() => newStory(shelf.id)} aria-label={`Write a new ${target.name} story`}>
          <span className="p-add-cover">
            <Icon name="plus" size={26} />
            New story
          </span>
        </button>
      </div>
    </section>
  );
}

/** The reading streak, once there is one: lit after today's story, a quiet reminder before it. */
function StreakChip() {
  const stories = useStore((s) => s.stories);
  const readingDays = useStore((s) => s.settings.readingDays);
  const { days, readToday } = streakOf(readingDays ?? [], Object.values(stories), Date.now());
  if (days === 0) return null;
  const label = `${days}-day streak`;
  return (
    <span className={`p-streak${readToday ? ' lit' : ''}`} title={readToday ? 'You read today' : 'Finish a story today to keep it going'}>
      <Icon name="flame" size={18} filled={readToday} />
      {readToday ? label : <>Keep your {label}</>}
    </span>
  );
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Up late?';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function Home() {
  const shelves = useStore((s) => s.shelves);
  const stories = useStore((s) => s.stories);
  const hasKey = useStore((s) => Boolean(activeKey(s.settings)));
  const providerName = useStore((s) => PROVIDERS[providerOf(s.settings.model)].name);
  const { addLanguage } = useAppActions();

  const next = nextToRead(stories);
  const nextShelf = next && shelves.find((s) => s.id === next.shelfId);
  // The story's first line, shown on the wide "Up next" card; the title is sentence 0 and is skipped.
  const opening = next?.sentences.find((sentence) => sentence.p >= 0)?.text;
  const unread = Object.values(stories).filter((s) => s.status === 'ready' && !s.readAt).length;
  const writing = Object.values(stories).filter(isInProgress).length;

  const sub = unread
    ? `${unread} new ${unread === 1 ? 'story is' : 'stories are'} waiting for you.`
    : writing
      ? `${writing} ${writing === 1 ? 'story is' : 'stories are'} being written.`
      : shelves.length
        ? 'All caught up. Write the next one.'
        : 'Short stories written for your level.';

  return (
    <div className={`p-screen p-home${next ? ' has-continue' : ''}`}>
      <header className="p-top">
        <span className="p-brand">
          <img src="./logo.svg" alt="" width="28" height="28" />
          Storyteller
        </span>
        <StreakChip />
      </header>

      <p className="p-kicker">{greeting()}</p>
      <h1 className="p-title">Your library</h1>
      <p className="p-sub">{sub}</p>

      {!hasKey && (
        <a className="p-notice" href={href({ name: 'settings' })}>
          <Icon name="key" />
          <span>
            <strong>Add your {providerName} API key</strong>
            <span>New stories can't be written without it.</span>
          </span>
          <Icon name="more" size={18} />
        </a>
      )}

      {shelves.length === 0 ? (
        <div className="p-empty">
          <div className="p-empty-books" aria-hidden="true">
            <span className="cover lvl-a1 pat-0" />
            <span className="cover lvl-b1 pat-2" />
            <span className="cover lvl-c2 pat-1" />
          </div>
          <h2>Start your first shelf</h2>
          <p>Pick the language you're learning. Three short stories are written for your level straight away.</p>
          <button type="button" className="btn accent wide" onClick={addLanguage}>
            Pick a language
          </button>
        </div>
      ) : (
        <>
          {shelves.map((shelf) => (
            <ShelfRail key={shelf.id} shelf={shelf} />
          ))}
          <button type="button" className="p-row-add" onClick={addLanguage}>
            <span className="p-row-add-icon">
              <Icon name="globe" />
            </span>
            Add a language
            <Icon name="more" size={18} />
          </button>
        </>
      )}

      {next && nextShelf && (
        <a className="p-continue" href={href({ name: 'read', id: next.id })}>
          <Cover story={next} size="sm" showState={false} />
          <span className="p-continue-text">
            <span className="p-continue-kicker">Up next</span>
            <strong lang={nextShelf.targetLang}>{next.title}</strong>
            {opening && (
              <span className="p-continue-line" lang={nextShelf.targetLang}>
                {opening}
              </span>
            )}
            <span className="p-continue-meta">
              New · {lang(nextShelf.targetLang).name} · {LENGTH_INFO[next.length].label}
            </span>
          </span>
          <span className="p-play" aria-hidden="true">
            <Icon name="play" size={18} />
          </span>
          <span className="sr-only">Start reading</span>
        </a>
      )}
    </div>
  );
}
