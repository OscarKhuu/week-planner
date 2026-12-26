# Week planner

A web page that plans your week. Set your hours, add tasks and goals, and press **Autoschedule**.

## What it does

- **Hours:** mark each half hour as work, free time or sleep, for every week or just one.
- **Tasks:** a length, plus an optional due date, priority, longest session and best time of day. Long tasks are split into sessions.
- **Goals:** an amount in sessions or hours, every week or between two dates, with no set day.
- **Fixed events:** one-off or weekly. Sessions are planned around them.
- **Autoschedule:** fits everything in, and says what did not fit and why. Finished and pinned sessions stay put.
- **Carry-over:** bring unfinished tasks into the next week, one by one, all at once or automatically.

## Run it

There is nothing to install or build. Open `index.html` in a browser, or run a local server (needs Python 3):

```
npm start
```

Then go to http://localhost:8000.

## Put it online with GitHub Pages

1. In the repository, open **Settings**, then **Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Pick `main` and `/ (root)`, then **Save**.

After a minute or two the site is at `https://YOUR-USERNAME.github.io/REPOSITORY-NAME/`.

## Where plans are saved

Each plan is saved in the browser it was made in (`localStorage`). There are no accounts and no server, so visitors cannot see each other's plans. A plan does not follow you to another device, and clearing the browser's site data deletes it.

## Files

| File | What is in it |
| --- | --- |
| `index.html` | Page layout and styles |
| `app.js` | Saving, screens, dialogs and dragging |
| `schedule.js` | The scheduler, as pure functions with no page access |
| `tests/schedule.test.js` | Example weeks and 400 random weeks |

The page can also run as a Claude artifact, where `app.js` saves to the artifact's database instead of the browser.

## How the scheduler works

Time is counted in 15-minute units. Work due this week is placed first, then goals and larger tasks due later, then everything else. Each session goes in the free slot with the lowest cost, which weighs how full the day is, how close the due date is, the preferred time of day and how spread out a goal's sessions are. Several orderings are tried, and the plan that leaves the least important work unplaced is kept.

Run the tests with `npm test`.
