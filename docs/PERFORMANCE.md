# Performance plan and results (December 2026)

## Plan

1. **Launch**: open from the session, fonts and data already on the phone. Never wait for the network behind the splash screen.
2. **Bundle**: import only the icon set, fonts, calendar and date functions the app uses.
3. **Saving**: change the screen first, send only the requests that are needed, and undo the change if the server says no.
4. **Typing and lists**: keep every busy screen compatible with React Compiler, and draw only the visible rows of long lists.
5. **Database**: add indexes for the filters the app uses (`supabase/migrations/0006_performance.sql`).
6. **Proof**: run the same measurements on the old and new code.

## Results

| What | Before | After |
|---|---|---|
| JavaScript bundle (Hermes) | 6.71 MB | 5.41 MB |
| Bundle plus fonts and images | 12.48 MB | 6.32 MB |
| Modules in the bundle | 2,724 | 2,219 |
| Views redrawn per letter, Log a Meal with 200 saved meals open | 1,668 | 10 |
| Views redrawn per letter, Saved Meals search (200 meals) | 1,061 | 38 |
| Views drawn to open Saved Meals (200 meals) | 1,882 | 165 |
| Requests to log a meal | 7 | 1 |
| Time until the form closes (150 ms per request, Chrome) | about 830 ms | about 230 ms |
| Recent meals query (160,000 meals, needs 0006) | 19.2 ms | 0.5 ms |

The request and timing rows are for a day that already has a meal. The first meal of a day needs more requests.
Redraw counts come from `npm run perf`, where native views are stand-ins that draw one screenful of the
virtualized list. Nothing here was measured on a phone.

### After the redesign

The table above compares the versions before and after the optimization. The later redesign was measured with
the same script: opening Saved Meals draws 154 views, a letter in its search redraws 38, a letter in the Log a
Meal food search redraws 6, logging still takes 1 request, and deleting still shows at once. Typing a letter in
the Log a Meal form went from 10 to 44 redrawn views, because the form now also has label nutrients and an amount.

## Second round (25 December 2026)

Measured by running the real Android release bundle in Node with `scripts/perf-bundle.cjs`: 200 saved meals, 12 foods
today, 120 exercises and 30 days of saved history. Node interprets the code (`--jitless`), like Hermes does, but on a
computer. The phone's own drawing and network are not included, so compare the two columns; a phone is slower.
Middle result of 3 runs.

| What | Before | After |
|---|---|---|
| Open the app until Home shows | 156 ms | 120 ms |
| Modules loaded before Home shows | 1,639 | 1,045 |
| First tap on Food | 30 ms | 1 ms |
| First tap on Workouts | 18 ms | under 1 ms |
| First tap on Profile | 12 ms | under 1 ms |
| Tap plus on a food, processor time | 12.2 ms | 9.1 ms |
| Tap plus ten times fast, requests sent (60 ms each) | 10 | 6 |
| Type a letter of reps in a workout, processor time | 5.5 ms | 3.7 ms |
| Written to the phone after one change | 355 KB | 5.6 KB |
| Number formatters set up per tap on plus | 14 | 0 |
| Accent-stripping calls per search letter (200 meals) | 201 | 0 |

Opening a workout, Log a Meal or Saved Meals costs about the same as before.

What changed:

- `metro.config.js` loads each module when it is first used, instead of every screen at launch.
- The other tabs are drawn out of sight shortly after Home shows. This sends their 3 requests at launch when their data
  is older than 5 minutes.
- `src/lib/split-persister.ts` saves each query under its own key and writes only what changed. It also drops saved food
  days after 7 days and saved workout days after 90, which used to pile up forever. They still load from the server.
- Quick taps on the same food skip amounts that a newer tap already replaced.
- Handles and food rows are memoized, so one change redraws one row.
- Numbers use one shared formatter, and searches prepare each name once.

## Keeping it fast

- `npm run check:compiler` fails when React Compiler starts skipping a component. The usual cause is
  `try/finally`, or `||`, `?:` and `?.` inside `try`. Move that code into a function outside the component.
- Take `mutate` out of a mutation (`const { mutate } = useDeleteMeal(...)`). The surrounding object changes on every render.
- Import from the exact path: `@expo/vector-icons/Ionicons`, `date-fns/format`, `react-native-calendars/src/calendar`.
- Raise `CACHE_VERSION` in `src/lib/queryClient.ts` when the shape of cached data changes.
- Use `formatNumber` from `src/lib/format-number.ts` instead of `toLocaleString()`.
- `scripts/perf-bundle.cjs` measures a release bundle. The commands are at the top of the file.
- `npm run perf -- /path/to/another/checkout` measures another version for comparison.
