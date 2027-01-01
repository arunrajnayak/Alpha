type RevealCallback = () => void;

const callbacks = new WeakMap<Element, RevealCallback>();
let sharedObserver: IntersectionObserver | null = null;

function getObserver(): IntersectionObserver | null {
  if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
    return null;
  }
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const rect = entry.boundingClientRect;
          const viewportBottom = entry.rootBounds?.bottom ?? window.innerHeight;
          const hasSize = rect.width > 0 || rect.height > 0;
          const visited = entry.isIntersecting || (hasSize && rect.top < viewportBottom);
          if (!visited) continue;
          const cb = callbacks.get(entry.target);
          sharedObserver?.unobserve(entry.target);
          callbacks.delete(entry.target);
          cb?.();
        }
      },
      {
        threshold: 0,
        rootMargin: '0px',
      },
    );
  }
  return sharedObserver;
}

/**
 * Observes an element with a single shared IntersectionObserver and fires
 * `onIntersect` once when it enters (or has already scrolled past) the viewport.
 * Guarantees no card, bar, sparkline, or number can ever stall on fast scrolling.
 */
export function observeReveal(element: Element, onIntersect: RevealCallback): () => void {
  const observer = getObserver();
  if (!observer) {
    onIntersect();
    return () => {};
  }

  callbacks.set(element, onIntersect);
  observer.observe(element);

  return () => {
    callbacks.delete(element);
    observer.unobserve(element);
  };
}
