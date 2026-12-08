import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Icon, LevelChip, Sheet, ShelfForm } from './parts';
import { lang } from '../lib/languages';
import { useStore } from '../lib/store';
import { go, href, type Route } from '../router';
import { Composer } from '../screens/Composer';

interface AppActions {
  /** Opens the new-story sheet: for this shelf, or asks which one when there are several. */
  newStory: (shelfId?: string) => void;
  addLanguage: () => void;
}

const Actions = createContext<AppActions>({ newStory: () => {}, addLanguage: () => {} });
export const useAppActions = () => useContext(Actions);

/**
 * The app frame: screens scroll on one dark canvas, with the navigation (Library, New story, Settings)
 * as a tab bar at the bottom of a phone and a rail down the left of a wider screen.
 * It also owns the sheets that "New story" and "Add a language" open.
 */
export function AppShell({ route, children }: { route: Route; children: ReactNode }) {
  const shelves = useStore((s) => s.shelves);
  const createShelf = useStore((s) => s.createShelf);
  const [composeFor, setComposeFor] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [adding, setAdding] = useState(false);

  // "#/shelf/<id>/new" opens the composer straight away (the desktop layout links there too).
  const composeRoute = route.name === 'shelf' && route.compose ? route.id : null;
  useEffect(() => {
    if (composeRoute) setComposeFor(composeRoute);
  }, [composeRoute]);

  const newStory = (shelfId?: string) => {
    const id = shelfId ?? (route.name === 'shelf' ? route.id : undefined);
    if (id) setComposeFor(id);
    else if (shelves.length === 0) setAdding(true);
    else if (shelves.length === 1) setComposeFor(shelves[0].id);
    else setPicking(true);
  };
  const closeComposer = () => {
    setComposeFor(null);
    // Drop "/new" from the address so Back does not reopen the composer.
    if (composeRoute) window.history.replaceState(null, '', href({ name: 'shelf', id: composeRoute }));
  };
  const composeShelf = shelves.find((s) => s.id === composeFor);
  const tab = route.name === 'settings' ? 'settings' : 'library';

  return (
    <Actions.Provider value={{ newStory, addLanguage: () => setAdding(true) }}>
      <main className="p-main">{children}</main>

      <nav className="tabbar" aria-label="Main">
        <a className={`tab${tab === 'library' ? ' on' : ''}`} href={href({ name: 'home' })} aria-current={tab === 'library' ? 'page' : undefined}>
          <span className="tab-ind">
            <Icon name="library" size={24} filled={tab === 'library'} />
          </span>
          <span className="tab-label">Library</span>
        </a>
        <button type="button" className="tab tab-new" onClick={() => newStory()}>
          <span className="tab-fab">
            <Icon name="plus" size={26} />
          </span>
          <span className="tab-label">New story</span>
        </button>
        <a className={`tab${tab === 'settings' ? ' on' : ''}`} href={href({ name: 'settings' })} aria-current={tab === 'settings' ? 'page' : undefined}>
          <span className="tab-ind">
            <Icon name="settings" size={24} filled={tab === 'settings'} />
          </span>
          <span className="tab-label">Settings</span>
        </a>
      </nav>

      {composeShelf && <Composer key={composeShelf.id} shelf={composeShelf} onDone={closeComposer} />}

      {picking && (
        <Sheet title="Which language?" onClose={() => setPicking(false)}>
          <ul className="p-pick">
            {shelves.map((shelf) => (
              <li key={shelf.id}>
                <button
                  type="button"
                  onClick={() => {
                    setPicking(false);
                    setComposeFor(shelf.id);
                  }}
                >
                  <span className="p-pick-name" lang={shelf.targetLang}>
                    {lang(shelf.targetLang).native}
                  </span>
                  <span className="p-pick-meta">
                    {lang(shelf.targetLang).name} → {lang(shelf.nativeLang).name}
                  </span>
                  <LevelChip level={shelf.level} />
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}

      {adding && (
        <Sheet title="New language" onClose={() => setAdding(false)}>
          <p className="muted">A shelf holds stories in one language, with every word translated into another. It starts with three short stories.</p>
          <ShelfForm
            submitLabel="Create shelf"
            onSubmit={(target, native, level) => {
              const shelf = createShelf(target, native, level);
              setAdding(false);
              go({ name: 'shelf', id: shelf.id });
            }}
          />
        </Sheet>
      )}
    </Actions.Provider>
  );
}
