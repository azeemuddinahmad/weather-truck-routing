import { useEffect, useMemo } from 'react'
import { Layer, Source, useMap } from 'react-map-gl/maplibre'
import type { ForecastClock } from '../forecast/clock'
import { frameAt } from '../forecast/timeline'
import type { CorridorGrid, CorridorHeatmap } from '../heatmap/corridorHeatmap'
import { padCorridor } from './heatmapPadding'
import { heatmapFeatures, heatmapLayer, heatmapWeight } from './heatmapStyle'
import { LAYER, SOURCE } from './layers'

type ReadyHeatmap = Extract<CorridorHeatmap, { status: 'ready' }>

interface HeatmapLayerProps {
  heatmap: ReadyHeatmap
  grid: CorridorGrid
  clock: ForecastClock
}

// HeatmapLayer shades the corridor beneath the routes; mount it once the map has loaded.
// Its data and layer are built once per heatmap; the slider only swaps the weight expression.
export function HeatmapLayer({ heatmap, grid, clock }: HeatmapLayerProps) {
  const { current: mapRef } = useMap()
  const data = useMemo(
    () => heatmapFeatures(padCorridor(heatmap.points, grid.spacing_mi)),
    [heatmap, grid],
  )
  // Under the street map's labels, so place names stay legible; else straight under the routes.
  const beforeId = useMemo(() => {
    const map = mapRef?.getMap()
    const labels = map
      ?.getLayersOrder()
      .find((id) => map.getLayer(id)?.type === 'symbol')
    return labels ?? LAYER.otherRoutesHit
  }, [mapRef])
  // The layer starts at the slider's frame, which may have moved while the forecast loaded.
  const { layer, frame } = useMemo(() => {
    const start = frameAt(heatmap.firstHour, clock.time())
    return { layer: heatmapLayer(grid, start), frame: start }
  }, [heatmap, grid, clock])

  useEffect(() => {
    const map = mapRef?.getMap()
    if (!map) return
    let shown = frame
    function follow() {
      const next = frameAt(heatmap.firstHour, clock.time())
      if (next === shown || !map?.getLayer(LAYER.heatmap)) return
      map.setPaintProperty(LAYER.heatmap, 'heatmap-weight', heatmapWeight(next))
      shown = next
    }
    follow()
    return clock.subscribe(follow)
  }, [mapRef, heatmap, clock, frame])

  return (
    <Source id={SOURCE.heatmap} type="geojson" data={data}>
      <Layer {...layer} beforeId={beforeId} />
    </Source>
  )
}
