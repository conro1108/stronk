# stronk

An offline lifting log. It keeps your workouts, program, exercise settings and
current session in this browser. Export a JSON backup in Settings before
moving devices or clearing browser data.

## Training

The default plan rotates through three full-body sessions, each with eight
exercises and 20 working sets. The last two are the ones to skip when time is
short: finish without them and only logged sets are saved. Tap the workout
name to pick another day. Tap a lift to see its next target, history and
settings.

- Tap any exercise during a workout. Use the arrows beside it to swap just
  for today. A partially completed exercise keeps its logged sets and the
  replacement takes the remaining sets. Use a new version when two machines
  have different resistance scales.
- Tap or hold the weight and rep controls, or type a number. A weight change
  carries through subsequent matching unlogged sets. Select a numbered set
  to correct or undo it. Zero reps records a miss.
- Tap the exercise name above the controls for the target explanation,
  form cues and setup. Heavy repeats the effort, normal builds reps until
  the range is full, and light can advance the load sooner.
- The rest timer is silent. Settings has a beep for when it ends.
- In Program, tap a lift to edit the day's sets and rep range. Weight jumps,
  rest time, rounding and progression pace apply to that lift on all days.
  Switch plan keeps customized routines available under Saved plans.

## Development

Run `npm ci`, then `npm run dev`. Only development mode accepts `?seed=6`
or `?wipe`. Both replace the local workout history. Use a separate browser
profile for testing.

- `npm test` checks progression, workout changes and backup handling.
- `npm run shot` uses Chrome to capture phone layouts against a running dev server.
- `npm run build` type-checks, builds the static app and writes the offline
  asset list into `dist/sw.js`. Serve `dist/` at the site root over HTTPS or
  localhost. `npm run preview` lets you test the production service worker.
- `npm run icons` regenerates the home-screen icons with Chrome.
