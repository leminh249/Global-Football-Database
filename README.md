<p align="center">
  <img src="public/assets/brand/logo.svg" width="112" height="112" alt="Global Football Database football crest" />
</p>

<h1 align="center">Global Football Database</h1>

<p align="center"><em>Create a football world. Follow every season.</em></p>

<p align="center">
  <img src="https://img.shields.io/badge/Football-World_simulation-166534?style=flat-square&amp;labelColor=143826" alt="Football world simulation" />
  <img src="https://img.shields.io/badge/Saves-Local_first-d97706?style=flat-square&amp;labelColor=143826" alt="Saves stored locally" />
</p>

<p align="center">
  <a href="#start-a-simulation">Start a simulation</a> &nbsp;·&nbsp;
  <a href="https://github.com/leminh249/Global-Football-Database/releases">Download builds</a> &nbsp;·&nbsp;
  <a href="docs/technical-guide.md">Technical guide</a>
</p>

A football world simulator that runs in your browser. Create a world, advance time, and watch clubs, national teams, and fictional players evolve across seasons.

You choose what to follow: a club’s rise, a player’s career, a league’s title race, or an international tournament. Clubs handle transfers and squad changes automatically.

## Why this project exists

Global Football Database is for football fans who enjoy simulation, statistics, and following football stories over time. It brings matches, transfers, player development, and season history into one world you can explore at your own pace.

The focus is simulating the whole football world. You can follow its progress without managing every club or making every decision.

## What you can do

- **Simulate seasons**: advance one week or several weeks at a time
- **Explore world football**: follow domestic leagues, cups, continental tournaments, and senior and U20 national teams
- **Follow careers**: track fictional players as they develop, transfer, and retire
- **Browse the details**: view match events, standings, statistics, squads, and past seasons
- **Create your own worlds**: keep separate saves and edit the starting club and league data
- **Keep your progress**: use autosave, export/import backups, and optional cloud sync

Club and competition names are real. Players, coaches, staff, and referees are fictional. Results belong to your simulated world.

## Start a simulation

1. Open the app and select **Create new world**.
2. Give it a name and choose a seed, the number used to generate its starting world.
3. Select **Start career**, then **Simulate week** to advance time.
4. Explore results, competitions, clubs, and player profiles between simulation steps.
5. Continue through the off-season and start the next season to follow the world’s history.

Progress saves automatically in your browser. Export a `.json.gz` backup from **Data** before clearing browser storage or moving devices.

## Run locally

Install Node.js 24, then run:

```bash
git clone https://github.com/leminh249/Global-Football-Database.git
cd Global-Football-Database
npm ci
npm run dev
```

Open [the local app](http://localhost:5173). Local simulation needs no account or backend. Once the app loads, you can simulate without a network connection; reopening it needs a host or local server.

For packaged Windows and Android builds, check [GitHub Releases](https://github.com/leminh249/Global-Football-Database/releases).

## Development

The app uses React, TypeScript, and Vite. Simulation runs in a Web Worker, and worlds save locally in IndexedDB. Optional cloud sync uses Express and PostgreSQL.

Common checks:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

See the [technical guide](docs/technical-guide.md) for architecture, cloud setup, server tests, and desktop, Android, and Docker builds.

## Credits and usage

Club names, competition names, and logos belong to their respective owners. The project uses them for educational, non-commercial description.

The repository has no license file. Contact the maintainer for usage terms before redistributing the code.
