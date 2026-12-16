// MapLibre 6 can't find its worker inside a bundle, so point it at the file Vite serves.
// The worker is self-contained; ?url, unlike ?worker&url, skips Vite's slow dev worker wrapper.
import { setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

setWorkerUrl(workerUrl)
