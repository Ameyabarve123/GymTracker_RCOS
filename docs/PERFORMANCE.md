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

## Keeping it fast

- `npm run check:compiler` fails when React Compiler starts skipping a component. The usual cause is
  `try/finally`, or `||`, `?:` and `?.` inside `try`. Move that code into a function outside the component.
- Take `mutate` out of a mutation (`const { mutate } = useDeleteMeal(...)`). The surrounding object changes on every render.
- Import from the exact path: `@expo/vector-icons/Ionicons`, `date-fns/format`, `react-native-calendars/src/calendar`.
- Raise `CACHE_VERSION` in `src/lib/queryClient.ts` when the shape of cached data changes.
- `npm run perf -- /path/to/another/checkout` measures another version for comparison.
