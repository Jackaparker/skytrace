# Skytrace

![Skytrace screenshot](docs/screenshot.png)

Replay any flight log in 3D. Drop in a CSV from a flight controller, drone, RC plane, or your own IMU logger, and Skytrace shows:

- a **3D aircraft** that follows the recorded roll, pitch, and heading, with a ground grid that scrolls with airspeed and drops away with altitude
- a **glass-cockpit attitude indicator** (artificial horizon, roll scale, heading)
- **telemetry graphs** you can scrub, including any column in the file
- a **flight summary**: duration, sample rate, max bank, pitch range, altitude range, max speed

It figures out the columns and units automatically (seconds, ms, or µs; degrees or radians). You can override anything under **Columns**.

## Run it

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm start
```

Click **Demo flight** to see a generated flight (takeoff, turns, an aileron roll, landing), or open `samples/demo_flight.csv`.

## Build an installer

```bash
npm run dist
```

This makes a Windows `.exe` installer, a Mac `.dmg`, or a Linux AppImage, depending on which computer you run it on. The output goes in `dist/`.

## Log format

Any CSV with a header row and a time column works. Recognized names include:

| Data | Column names |
|---|---|
| Time | `time`, `time_s`, `time_ms`, `TimeUS`, `timestamp` |
| Roll / Pitch | `roll`, `pitch` (optional `_deg` / `_rad` suffix) |
| Heading | `yaw`, `heading`, `hdg` |
| Altitude | `alt`, `altitude`, `baro_alt` |
| Airspeed | `airspeed`, `speed`, `spd`, `ias` |

## Controls

| Key | Action |
|---|---|
| Space | Play / pause |
| ← / → | Skip 5 s |
| Home / End | Jump to start / end |
| 1 / 2 | Orbit / chase camera |

You can also click or drag on any graph to jump to that moment.

## Project layout

```
main.cjs            Electron main process (window, menus, file dialog)
preload.cjs         Safe bridge between the window and the main process
index.html          App layout
renderer/
  app.js            UI wiring and playback loop
  scene.js          three.js aircraft, ground, cameras
  hud.js            Attitude indicator drawing
  plots.js          Fast scrub-able time-series graphs
  parser.js         CSV parsing, column/unit detection, interpolation
  demo.js           Demo flight generator
scripts/make-sample.js   Regenerates samples/demo_flight.csv
```

## Ideas for next versions

- Read ArduPilot `.bin` and PX4 `.ulg` logs directly
- 3D flight path from GPS lat/lon
- Swap the plane for a quadcopter model
- Compare two flights side by side

MIT License © 2026 Jackson Parker
