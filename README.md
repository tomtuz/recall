<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-night.webp">
    <img src="assets/logo-day.webp" height="92" alt="Recall">
  </picture>
</p>
<p align="center">
  <b>Flashcards that come back when you need them.</b><br>
  <sub>Make a course, study the cards that are due, see what comes next.</sub>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/cards-night.webp">
  <img src="assets/cards-day.webp" alt="Three cards: a planet that would float, the first photo of a black hole, and the three hearts of an octopus">
</picture>

- **Courses, topics, cards** · write your own, import them, or copy a public course
- **Spaced repetition** · rate each answer, and the next date follows from it
- **Phone and computer** · day and night, also without a connection
- **Your account** · sessions you can end, two-step sign-in

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/window-night.webp">
  <img src="assets/window-day.webp" alt="The home page with its courses and 23 cards ready, and a phone with the answer about the black hole">
</picture>

## One card, one year

Answer **Good** every time, and a card needs eight looks in its first year. Forget it, and it is back the same day.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/year-night.webp">
  <img src="assets/year-day.webp" alt="A year of 52 weeks with eight marked days. The gaps between them are 1, 2, 5, 12, 30, 75 and 180 days">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/backs-night.webp">
  <img src="assets/backs-day.webp" alt="Five card backs with gold pictures: a ship, a planet, an owl, a brain and a proof">
</picture>

## How it is built

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/parts-night.webp">
  <img src="assets/parts-day.webp" alt="The web app (React 19, TypeScript, Vite) talks to the REST API (ASP.NET Core, .NET 10), which keeps its data in PostgreSQL">
</picture>

## Start

Needs the .NET 10 SDK, Node.js 22 and Docker. On Windows, one command starts everything:

```ps1
./index.ps1
```

On any other system, the database and the API:

```sh
docker run -d --name recall-pg -p 127.0.0.1:25432:5432 -e POSTGRES_USER=recall -e POSTGRES_PASSWORD=recall -e POSTGRES_DB=recall postgres:16-alpine
dotnet run --project Recall.Api
```

and the web app in a second terminal:

```sh
npm --prefix Recall.Web ci --ignore-scripts
npm --prefix Recall.Web run dev
```

Then open <http://localhost:25173> and sign in as `learner@recall.local` with `Learner123!`.

## Labs

| | Lab | Where |
|---|---|---|
| 1 | REST API | [`labs/lab1`](labs/lab1/), [`api-spec.yaml`](api-spec.yaml) |
| 2 | Sign-in and roles | [`labs/lab2`](labs/lab2/README.md) |
| 3 | Web app | [`Recall.Web`](Recall.Web/README.md) |

Project task, settings, hosting and API notes: [wiki](https://github.com/tomtuz/recall/wiki).
