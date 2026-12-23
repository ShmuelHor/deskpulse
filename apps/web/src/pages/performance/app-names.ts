import type { App } from '@deskpulse/shared/sessions';

/** Turns the ids and process names the services report into the names people know. */
export interface AppNames {
  readonly ofAppId: (appId: string) => string;
  /** A culprit's container is its name; otherwise its process name, matched to an app. */
  readonly ofProcess: (process: {
    readonly comm: string;
    readonly container: string | null;
  }) => string;
}

/** `org.mozilla.firefox` is known as `firefox`, `google-chrome` as `chrome`. */
function shortIds(appId: string): string[] {
  const segment = appId.split('.').at(-1) ?? appId;
  return [segment, segment.split('-').at(-1) ?? segment];
}

/** The one app that matches, or undefined when none or several do: a wrong name is worse than a raw one. */
function onlyMatch(apps: readonly App[], matches: (app: App) => boolean): App | undefined {
  const found = apps.filter(matches);
  return found.length === 1 ? found[0] : undefined;
}

/** Name lookups over the apps the sessions service knows. Every name it returns is untrusted text. */
export function appNamesFrom(apps: readonly App[]): AppNames {
  return {
    ofAppId: (appId) =>
      apps.find((app) => app.id === appId)?.name ?? appId.split('.').at(-1) ?? appId,
    ofProcess: ({ comm, container }): string => {
      if (container !== null) {
        return container;
      }
      const wanted = comm.toLowerCase();
      const app =
        onlyMatch(apps, ({ id, name }) => [id, name].some((v) => v.toLowerCase() === wanted)) ??
        onlyMatch(apps, ({ id }) => shortIds(id.toLowerCase()).includes(wanted));
      return app?.name ?? comm;
    },
  };
}

const SENTENCE_NAME_LENGTH = 32;

/** A name short enough for a sentence, where CSS cannot shorten one word of it. */
export function shortened(name: string): string {
  const letters = Array.from(name);
  return letters.length <= SENTENCE_NAME_LENGTH
    ? name
    : `${letters.slice(0, SENTENCE_NAME_LENGTH).join('')}…`;
}

/**
 * Wraps a name in Unicode isolates before it goes into a sentence, so a right-to-left name,
 * or a hostile direction character in one, cannot reorder the words around it.
 */
export function isolate(name: string): string {
  return `\u2068${name}\u2069`;
}
