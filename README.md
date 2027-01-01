<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/opening-night.webp">
  <img src="assets/opening-day.webp" alt="Recall. Flashcards that come back when you need them. Beside it a dark card with a gold edge: what does the first photo of a black hole really show?">
</picture>

<p align="center">
  Make a course, study the cards that are due, see what comes next.
</p>
<p align="center">
  <a href="#start">Start</a> ·
  <a href="https://github.com/tomtuz/recall/wiki">Project task</a> ·
  <a href="https://github.com/tomtuz/recall/wiki/Running">Running</a> ·
  <a href="https://github.com/tomtuz/recall/wiki/Hosting">Hosting</a> ·
  <a href="https://github.com/tomtuz/recall/wiki/API">API</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/window-night.webp">
  <img src="assets/window-day.webp" alt="The home page with its courses and 23 cards ready, and a phone with a card that has a formula, a moving picture of two waves and a table">
</picture>

- **Courses, topics, cards** · write your own, import them, or copy a public course
- **Spaced repetition** · rate each answer, and the next date follows from it
- **Phone and computer** · day and night, also without a connection
- **Your account** · sessions you can end, two-step sign-in

Built with React and TypeScript, ASP.NET Core on .NET 10, and PostgreSQL.

## Start

Needs the .NET 10 SDK, Node.js 22 and Docker.

Windows:

```ps1
./index.ps1
```

Linux and macOS:

```sh
sh index.sh
```

Then open <http://localhost:25173> and sign in as `learner@recall.local` with `Learner123!`.
