# focus

Focus mode: profiles, the mute and restore commands for the agent, and the decision for every alert
(deliver now, queue, or drop) (SPEC §5 focus). Internal only: the gateway is its one caller, on the
`core` network.

## Layout

| Path               | Role                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------ |
| `src/domain/`      | Pure logic: the alert rule, duplicates, mute plans, end times, session summary. No IO, never reads the clock |
| `src/use-cases/`   | One function per operation. Runs domain logic inside one transaction of the `FocusStore` port                |
| `src/adapters/`    | The Postgres `FocusStore`. Parameterized SQL only, every row parsed with Zod                                 |
| `src/routes/`      | Thin: the schema for each part, a use case call, nothing else                                                |
| `src/contracts.ts` | Gateway-to-service contracts with no public counterpart, built from `@deskpulse/shared` schemas              |
| `migrations/`      | SQL migrations, applied by service-kit on start                                                              |

## Alerts

The rule is fixed and has no settings (SPEC §5 focus):

| Alert              | In focus | Not in focus |
| ------------------ | -------- | ------------ |
| `battery-critical` | deliver  | deliver      |
| any other          | queue    | deliver      |

- **Duplicates:** one alert per `alertKey` per 10 min, counted from when the service let the
  previous one through (delivered or queued), so it holds for `battery-critical` too. A repeat
  inside the window is dropped and counted in `rateLimited`.
- A session lists its newest 500 held alerts and counts them all. They live as long as the
  session. `queued_alerts` is left only for the previous version, and ages out after 90 days.

## Focus sessions

- `POST /start` takes a duration or `until HH:MM`, read in `TZ` (the next time the local clock
  shows it, so tomorrow if it has passed). Without a `profileId` the oldest profile is used; a
  migration seeds one, `Default`, that mutes every discovered app.
- **Muting:** the profile's `mutedApps`, plus, with `muteNewApps`, every known app. `exceptions`
  are never muted. The muted set is stored with the session, so closing it restores exactly that.
- Starting while a session is open switches to the new profile: only the apps it no longer mutes
  are restored.
- A session closes on `POST /stop`, on a new `POST /start`, or, once it has run out, on the next
  `POST /route`, which is why `/route` accepts an empty batch. Its `FocusSummary` is readable from
  the moment its end time passes, closed or not.
- `POST /extend` reads the clock only once it holds the writers' lock, so it cannot revive a
  session that ended while it waited. No session runs longer than 24 hours from its start.
- `GET /state` reports a session past its end as over without changing anything.
- A running focus keeps the mutes it started with; profile edits apply from the next start. The
  running focus's profile cannot be deleted (409).

## API

| Route                  | Request           | Reply                                                           |
| ---------------------- | ----------------- | --------------------------------------------------------------- |
| `GET /state`           |                   | `FocusState`                                                    |
| `POST /start`          | `FocusStart`      | `FocusChange`, or 409 past 24 hours                             |
| `POST /stop`           |                   | `FocusChange`                                                   |
| `POST /extend`         | `FocusExtend`     | `FocusState`, or 409 past 24 hours                              |
| `GET /summary`         |                   | `FocusSummary` or `null`                                        |
| `GET /summary/:id`     |                   | `FocusSummary`, or 404                                          |
| `GET /held`            |                   | `HeldAlerts`                                                    |
| `POST /route`          | `RouteRequest`    | `RouteResult`: `deliver[]`, `queued`, `rateLimited`             |
| `GET /queue`           |                   | `AlertQueue` (deprecated)                                       |
| `GET /profiles`        |                   | `ProfileList`                                                   |
| `POST /profiles`       | `ProfileInput`    | `Profile` (201), or 409 at 500 profiles                         |
| `PUT /profiles/:id`    | `ProfileInput`    | `Profile`, or 404                                               |
| `DELETE /profiles/:id` |                   | 204, 404, or 409 for the running focus's profile                |
| `GET /known-apps`      |                   | `KnownAppList`                                                  |
| `POST /known-apps`     | `KnownAppsReport` | `KnownAppsResult`: how many were new; at most 500 apps are kept |

Postgres `text` and `jsonb` cannot hold U+0000, so free text (profile and app names, alert params)
is stored with U+FFFD in its place rather than failing the request.
