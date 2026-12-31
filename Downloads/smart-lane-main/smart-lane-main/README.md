# Smart Adaptive Traffic Signal System

A web app that counts the vehicles in each of the 4 lanes of a junction and decides which lane gets the green signal, and for how long. Busy lanes go first, ambulances get priority, and no lane is left waiting forever.

> This is a demo project. It is not safe for controlling real traffic lights.

## Features

- **Real vehicle counting** from photos or videos: cars, bikes, buses, trucks, autos and ambulances
- **Boxes on photos** around every counted vehicle, so the count can be checked by eye
- **Fair signal order**: a lane that keeps being the busiest cannot block the others
- **Ambulance priority**, including ending another lane's green early
- **Green time based on traffic**, from 15 to 60 seconds
- **Runs in the browser**: photos and videos are not uploaded to any server

## Getting started

You need [Node.js](https://nodejs.org/) 22.12 or newer (20.19 also works) and a recent version of Chrome or Edge.

```bash
npm install
npm run dev
```

Open the address shown in the terminal, usually http://localhost:5173/. Opening `index.html` directly does not work.

An internet connection is needed for the page styling, which loads Tailwind CSS from a CDN.

## How to use it

1. Upload a photo or video for each of the 4 lanes.
2. Click **Analyze All Lanes**. The first analysis is the slowest, because the model has to load.
3. Check the counts, and the boxes on the photos.
4. Click **Start Adaptive Signals**.

For the best counts, use pictures that show only the waiting lane.

## How it works

```mermaid
flowchart TD
    A[Upload a photo or video for each lane] --> B[Model finds the vehicles in each lane]
    B --> C[Count by type and remove duplicates]
    C --> D{New ambulance?}
    D -- Yes --> G[Give that lane the green signal]
    D -- No --> E{Has a lane missed 3 turns?}
    E -- Yes --> G
    E -- No --> F[Pick the highest score: vehicles + 10 per missed turn]
    F --> G
    G --> H[Green for 15-60 s, the last 3 s shown as yellow]
    H --> D
    B -. videos are recounted while the signals run .-> B
```

### 1. Counting vehicles

The app uses [D-FINE](https://huggingface.co/onnx-community/dfine_l_obj365-ONNX), an object detection model trained on the Objects365 dataset, which has classes for ambulances and rickshaws. It runs with ONNX Runtime Web on the graphics card (WebGPU), or on the processor if that is not available.

1. The model looks at the whole picture, then at 4 overlapping close-ups to find smaller vehicles.
2. If more than 20 vehicles are found, it also looks at 9 smaller close-ups.
3. A vehicle found more than once is counted once.

A photo is counted once. Videos are recounted regularly while the signals are running.

### 2. Choosing the next lane

These rules are applied in order:

1. **Ambulance:** a lane with a newly detected ambulance goes first. If it has just had a green, lanes covered by rule 2 go before it.
2. **Waited too long:** a lane that has missed 3 turns goes next.
3. **Busiest:** otherwise the highest score wins, where score = vehicles + 10 for each missed turn.

A lane does not get two greens in a row while vehicles are waiting elsewhere, unless it has a new ambulance. Empty lanes are skipped.

If a new ambulance is detected in another lane, the current green changes to yellow for 3 seconds and the ambulance's lane goes next.

### 3. Setting the green time

Each vehicle counts as a number of cars, and each car adds 1.5 seconds. The result is kept between 15 and 60 seconds.

| Vehicle | Counts as |
|---|---|
| Car, auto, ambulance | 1 car |
| Bike | 0.5 car |
| Bus, truck | 2.5 cars |

A lane released for a new ambulance always gets 60 seconds.

## Project structure

| File | Purpose |
|---|---|
| `src/App.jsx` | The page, the signal timer and the uploads |
| `src/scheduler.js` | Chooses the next lane and its green time |
| `src/detection.js` | Turns the model's output into vehicle counts |
| `src/detector.worker.js` | Runs the model in the background |
| `src/detector.js` | Connects the page to the background worker |
| `src/*.test.js` | Tests for the scheduler and the counting |
| `public/models/` | The detection model (95 MB) |

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app for development |
| `npm test` | Runs the tests |
| `npm run lint` | Checks the code style |
| `npm run build` | Creates a production build in `dist` |
| `npm run preview` | Shows the production build locally |

## Deployment

Every push to `main` builds the app and publishes it to GitHub Pages, using `.github/workflows/deploy.yml` at the root of the repository. In the repository settings, **Pages > Source** must be set to **GitHub Actions**. If the repository is renamed, change `base` in `vite.config.js` to the new name.

## Known limits

- In heavy jams, small and distant vehicles are missed, so the count is too low.
- Every vehicle in view is counted, including those on the other side of the road.
- Some ambulances are missed, and distant autos can be counted as cars.
- Without a usable graphics card, counting is much slower.
- Live camera streams are not supported yet, only uploaded photos and videos.

## Built with

React, Vite, Tailwind CSS, ONNX Runtime Web and D-FINE.
