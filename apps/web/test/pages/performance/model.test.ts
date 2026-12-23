// biome-ignore-all lint/style/noMagicNumbers: the tests spell out times and sizes

import type { Incident } from '@deskpulse/shared/system';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { appNamesFrom } from '../../../src/pages/performance/app-names.js';
import { dayRangeOf } from '../../../src/pages/performance/day-range.js';
import { formatDuration, formatHoursMinutes } from '../../../src/pages/performance/format.js';
import { topConsumers } from '../../../src/pages/performance/power-use.js';
import {
  freezesIn,
  heatAndMemoryOf,
  mainCulprit,
  rankApps,
  slowdownsIn,
  stuckMs,
} from '../../../src/pages/performance/slowdowns.js';

const at = (time: string): number => Date.parse(`2026-11-08T${time}:00.000Z`);
const WINDOW = { startMs: at('00:00'), endMs: at('23:59'), nowMs: at('12:00') };

function incident(
  type: Incident['type'],
  start: string,
  end: string | null,
  overrides: Partial<Incident> = {},
): Incident {
  return {
    id: `${type}-${start}`,
    type,
    start: new Date(at(start)).toISOString(),
    end: end === null ? null : new Date(at(end)).toISOString(),
    peak: 50,
    culprits: [{ pid: 1, comm: 'chrome', container: null, cpuPct: 1, rssBytes: 1 }],
    ...overrides,
  };
}

describe('slowdownsIn', () => {
  it('keeps the pressure incidents only, oldest first', () => {
    const list = slowdownsIn(
      [
        incident('io', '10:00', '10:01'),
        incident('thermal', '09:00', '09:05'),
        incident('memory-leak', '09:00', '09:05'),
        incident('cpu', '08:00', '08:02'),
      ],
      WINDOW,
    );

    expect(list.map(({ type }) => type)).toEqual(['cpu', 'io']);
  });

  it('lasts until now while open, and starts no earlier than the window', () => {
    const [open] = slowdownsIn([incident('cpu', '11:00', null)], {
      ...WINDOW,
      startMs: at('11:30'),
    });

    expect(open).toMatchObject({ startMs: at('11:30'), endMs: at('12:00'), ongoing: true });
  });

  it('drops an incident that ended before the window', () => {
    const list = slowdownsIn([incident('cpu', '01:00', '02:00')], {
      ...WINDOW,
      startMs: at('03:00'),
    });

    expect(list).toEqual([]);
  });
});

describe('episodes', () => {
  const critical = [
    incident('memory', '09:00', '09:04'),
    incident('memory-critical', '09:01', '09:03'),
  ];

  it('counts memory filling up and running out as one slowdown', () => {
    const list = slowdownsIn(critical, WINDOW);

    expect(list).toMatchObject([
      { type: 'memory-critical', startMs: at('09:00'), endMs: at('09:04') },
    ]);
    expect(heatAndMemoryOf(critical, WINDOW).memoryFilled).toBe(1);
  });

  it('joins a chain of overlaps and keeps apart what does not overlap', () => {
    const list = slowdownsIn(
      [
        incident('cpu', '09:00', '09:05'),
        incident('cpu', '09:04', '09:10'),
        incident('cpu', '09:20', '09:21'),
      ],
      WINDOW,
    );

    expect(list.map(({ endMs }) => endMs)).toEqual([at('09:10'), at('09:21')]);
  });

  it('keeps different resources apart, even nested', () => {
    const list = slowdownsIn(
      [incident('memory', '09:00', '09:10'), incident('cpu', '09:02', '09:03')],
      WINDOW,
    );

    expect(list).toHaveLength(2);
  });

  it('leaves out one that ended exactly as the day began', () => {
    const list = slowdownsIn([incident('cpu', '01:00', '02:00')], {
      ...WINDOW,
      startMs: at('02:00'),
    });

    expect(list).toEqual([]);
  });
});

const appOf = (comm: string): Incident['culprits'] => [
  { pid: 1, comm, container: null, cpuPct: 1, rssBytes: 1 },
];
const freezes = (incidents: Incident[]): ReturnType<typeof freezesIn> =>
  freezesIn(slowdownsIn(incidents, WINDOW), ({ comm }) => comm);

describe('freezesIn', () => {
  it('counts three resources overlapping as one freeze', () => {
    const list = freezes([
      incident('memory', '09:00', '09:04'),
      incident('io', '09:00', '09:04'),
      incident('cpu', '09:01', '09:03'),
    ]);

    expect(list).toHaveLength(1);
    expect(stuckMs(list)).toBe(4 * 60_000);
  });

  it('counts spans that touch as one freeze', () => {
    const list = freezes([incident('memory', '09:00', '09:02'), incident('cpu', '09:02', '09:05')]);

    expect(list).toMatchObject([{ startMs: at('09:00'), endMs: at('09:05') }]);
  });

  it('keeps two separate freezes apart', () => {
    const list = freezes([incident('memory', '09:00', '09:02'), incident('cpu', '10:00', '10:01')]);

    expect(list).toHaveLength(2);
    expect(stuckMs(list)).toBe(3 * 60_000);
  });

  it('blames the app with the longest part in the freeze', () => {
    const [freeze] = freezes([
      incident('memory', '09:00', '09:04', { culprits: appOf('code') }),
      incident('cpu', '09:01', '09:02', { culprits: appOf('chrome') }),
    ]);

    expect(freeze?.app).toBe('code');
  });

  it('blames nobody on an equal share or when no app is known', () => {
    const tied = freezes([
      incident('memory', '09:00', '09:04', { culprits: appOf('code') }),
      incident('cpu', '09:00', '09:04', { culprits: appOf('chrome') }),
    ]);
    const unknown = freezes([incident('memory', '09:00', '09:04', { culprits: [] })]);

    expect([tied[0]?.app, unknown[0]?.app]).toEqual([undefined, undefined]);
  });
});

describe('mainCulprit', () => {
  const rank = (...apps: string[]): ReturnType<typeof rankApps> =>
    rankApps(
      freezes(
        apps.map((comm, hour) =>
          incident('cpu', `0${hour}:00`, `0${hour}:01`, { culprits: appOf(comm) }),
        ),
      ),
    );

  it('names the app behind most of the freezes', () => {
    expect(mainCulprit(rank('code', 'chrome', 'chrome'), 3)).toBe('chrome');
  });

  it('names nobody when the lead is half or less', () => {
    expect(mainCulprit(rank('code', 'chrome'), 2)).toBeUndefined();
    expect(mainCulprit(rank('chrome', 'chrome', 'code', 'node', 'gcc'), 5)).toBeUndefined();
    expect(mainCulprit(rank(), 0)).toBeUndefined();
  });

  it('counts the freezes that have no known app', () => {
    expect(mainCulprit(rank('chrome'), 5)).toBeUndefined();
  });
});

describe('heatAndMemoryOf', () => {
  it('sums up overheating, full memory and the latest leak', () => {
    const incidents = [
      incident('thermal', '08:00', '08:01', { peak: 96 }),
      incident('thermal', '09:00', '09:01', { peak: 99 }),
      incident('memory', '10:00', '10:01'),
      incident('memory-leak', '10:30', null, { peak: 2048, culprits: [] }),
    ];
    const heat = heatAndMemoryOf(incidents, WINDOW);

    expect(heat).toEqual({
      overheated: 2,
      hottest: 99,
      memoryFilled: 1,
      leak: { culprit: undefined, bytesPerHour: 2048 },
    });
  });
});

describe('appNamesFrom', () => {
  const names = appNamesFrom([
    { id: 'google-chrome', name: 'Google Chrome', icon: null },
    { id: 'org.mozilla.firefox', name: 'Firefox', icon: null },
    { id: 'com.one.editor', name: 'One', icon: null },
    { id: 'com.two.editor', name: 'Two', icon: null },
  ]);
  const of = (comm: string, container: string | null = null): string =>
    names.ofProcess({ comm, container });

  it('matches a process name to its app', () => {
    expect(of('chrome')).toBe('Google Chrome');
    expect(of('firefox')).toBe('Firefox');
  });

  it('keeps the process name when two apps could be it', () => {
    expect(of('editor')).toBe('editor');
  });

  it('names a container by its own name', () => {
    expect(of('node', 'shop-web-1')).toBe('shop-web-1');
  });

  it('shortens an unknown app id', () => {
    expect(names.ofAppId('org.example.Notes')).toBe('Notes');
    expect(names.ofAppId('google-chrome')).toBe('Google Chrome');
  });
});

describe('topConsumers', () => {
  it('ranks by energy used, not by the draw while in use', () => {
    const top = topConsumers(
      [
        { appId: 'updater', averageW: 20, seconds: 60 },
        { appId: 'game', averageW: 19, seconds: 60 },
        { appId: 'chrome', averageW: 12, seconds: 18_000 },
      ],
      2,
    );

    expect(top.map(({ appId }) => appId)).toEqual(['chrome', 'updater']);
  });
});

describe('dayRangeOf', () => {
  it('spans local midnight to midnight, and the week before', () => {
    const day = dayRangeOf(new Date(2026, 10, 8, 15, 30));

    expect(day.date).toBe('2026-11-08');
    expect(day.startMs).toBe(new Date(2026, 10, 8).getTime());
    expect(day.endMs).toBe(new Date(2026, 10, 9).getTime());
    expect(day.weekStartMs).toBe(new Date(2026, 10, 2).getTime());
  });
});

describe('dayRangeOf across a clock change', () => {
  const HOUR_MS = 3_600_000;
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ['the clocks go forward', 2, 29, 23],
    ['the clocks go back', 9, 25, 25],
  ])('spans the whole day when %s', (_, month, date, hours) => {
    vi.stubEnv('TZ', 'Europe/Berlin');

    const day = dayRangeOf(new Date(2026, month, date, 15));

    expect((day.endMs - day.startMs) / HOUR_MS).toBe(hours);
  });
});

describe('formatting', () => {
  it('never says a slowdown lasted nothing', () => {
    expect(formatDuration(5_000, 'en')).toBe('1 min');
    expect(formatDuration(65 * 60_000, 'en')).toBe('1 hr 5 min');
    expect(formatDuration(120 * 60_000, 'en')).toBe('2 hr');
  });

  it('writes the time left as hours and minutes', () => {
    expect(formatHoursMinutes(215)).toBe('3:35');
  });
});
