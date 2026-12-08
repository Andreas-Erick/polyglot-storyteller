import { useEffect, useState } from 'react';
import { log } from '../lib/log';
import { useStore } from '../lib/store';

/** Object URLs of cover pictures already read from storage, by story id. A picture never changes once drawn. */
const loaded = new Map<string, string>();
const loading = new Map<string, Promise<string | null>>();

/** The URL of a story's cover picture, or null while it loads, when it has none, or when `wanted` is false. */
export function useCoverPicture(storyId: string, wanted: boolean): string | null {
  const loadCover = useStore((s) => s.loadCover);
  // Read the cache during render, so a cover that was shown before appears on the first frame, not after a flash.
  const [url, setUrl] = useState<string | null>(() => (wanted ? (loaded.get(storyId) ?? null) : null));

  useEffect(() => {
    if (!wanted) {
      setUrl(null);
      return;
    }
    const known = loaded.get(storyId);
    if (known) {
      setUrl(known);
      return;
    }
    let live = true;
    let pending = loading.get(storyId);
    if (!pending) {
      pending = loadCover(storyId)
        .then((image) => {
          if (!image) return null;
          const made = URL.createObjectURL(new Blob([image.bytes as BlobPart], { type: image.mimeType }));
          loaded.set(storyId, made);
          return made;
        })
        .catch((error: unknown) => {
          // The cover falls back to its colours; the log keeps why the picture could not be read.
          log.error('cover.read_failed', error, { storyId });
          return null;
        })
        .finally(() => loading.delete(storyId));
      loading.set(storyId, pending);
    }
    void pending.then((found) => {
      if (live) setUrl(found);
    });
    return () => {
      live = false;
    };
  }, [storyId, wanted, loadCover]);

  return url;
}
