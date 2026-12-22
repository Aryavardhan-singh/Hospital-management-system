import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { useTheme } from '@/context/ThemeContext'
import { Maximize2, Minimize2 } from 'lucide-react'
import { Map, NavigationControl, Popup, setWorkerUrl } from 'maplibre-gl'
import type { GeoJSONSource } from 'maplibre-gl'
import mapLibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { FeatureCollection } from 'geojson'

setWorkerUrl(mapLibreWorkerUrl)

const STREET_STYLE_LIGHT = 'https://tiles.openfreemap.org/styles/liberty'
const STREET_STYLE_DARK = 'https://tiles.openfreemap.org/styles/dark'

function getStreetStyle(isDark: boolean) {
  return isDark ? STREET_STYLE_DARK : STREET_STYLE_LIGHT
}

type MarkerKind = 'citizen' | 'hospital' | 'ambulance'
type MapMode = 'street' | 'satellite'

export interface MapLibreMapMarker {
  id: string
  title: string
  detail?: string
  kind: MarkerKind
  lat: number
  lng: number
  color?: 'green' | 'amber' | 'red'
  status?: 'idle' | 'enroute' | 'occupied'
  rank?: number
  heading?: number
}

export interface MapLibreMapHandle {
  /** Fly the map camera to the ambulance marker. */
  flyToAmbulance: () => void
}

interface MapLibreMapViewProps {
  center: [number, number]
  markers: MapLibreMapMarker[]
  routeCoordinates?: [number, number][]
  className?: string
  fitMarkersOnLoad?: boolean
  initialZoom?: number
  /** Accepted for caller compatibility; flat vector markers are always rendered reliably. */
  alwaysShowModel?: boolean
}

const HOSPITAL_COLORS: Record<'green' | 'amber' | 'red', string> = {
  green: '#0f766e',
  amber: '#d97706',
  red: '#e11d48',
}

const AMBULANCE_COLORS: Record<'idle' | 'enroute' | 'occupied', string> = {
  idle: '#475569',
  enroute: '#2563eb',
  occupied: '#ea580c',
}

function drawMarker(kind: MarkerKind, fill: string, rank?: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 56
  canvas.height = 56
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Could not draw the map marker.')

  // Soft outer shadow ring for contrast on both light/dark & satellite maps
  context.beginPath()
  context.arc(28, 28, 24, 0, Math.PI * 2)
  context.fillStyle = 'rgba(15, 23, 42, 0.25)'
  context.fill()

  context.beginPath()
  context.arc(28, 28, 21, 0, Math.PI * 2)
  context.fillStyle = fill
  context.fill()
  context.lineWidth = 3
  context.strokeStyle = '#ffffff'
  context.stroke()

  if (kind === 'hospital') {
    if (rank != null) {
      // Draw the rank number directly inside the circle so it never depends on font glyphs
      context.fillStyle = '#ffffff'
      context.font = '800 22px system-ui, -apple-system, sans-serif'
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillText(String(rank), 28, 29)
    } else {
      context.strokeStyle = '#ffffff'
      context.lineWidth = 4
      context.lineCap = 'round'
      context.beginPath()
      context.moveTo(28, 19)
      context.lineTo(28, 37)
      context.moveTo(19, 28)
      context.lineTo(37, 28)
      context.stroke()
    }
  } else if (kind === 'ambulance') {
    context.fillStyle = '#ffffff'
    context.beginPath()
    context.roundRect(14, 22, 19, 13, 2)
    context.moveTo(33, 25)
    context.lineTo(39, 25)
    context.lineTo(43, 30)
    context.lineTo(43, 35)
    context.lineTo(33, 35)
    context.closePath()
    context.fill()
    context.fillStyle = fill
    context.beginPath()
    context.arc(22, 36, 3, 0, Math.PI * 2)
    context.arc(37, 36, 3, 0, Math.PI * 2)
    context.fill()
    context.strokeStyle = fill
    context.lineWidth = 2.2
    context.beginPath()
    context.moveTo(23.5, 25)
    context.lineTo(23.5, 32)
    context.moveTo(20, 28.5)
    context.lineTo(27, 28.5)
    context.stroke()
  } else {
    context.beginPath()
    context.arc(28, 28, 7.5, 0, Math.PI * 2)
    context.fillStyle = '#ffffff'
    context.fill()
  }

  return context.getImageData(0, 0, 56, 56)
}

function markerIcon(marker: MapLibreMapMarker) {
  if (marker.kind === 'citizen') return 'citizen-marker'
  if (marker.kind === 'ambulance') return `ambulance-${marker.status ?? 'idle'}`
  const color = marker.color ?? 'green'
  if (marker.rank != null) return `hospital-${color}-rank-${marker.rank}`
  return `hospital-${color}`
}

function ensureMarkerImages(map: Map, markers: MapLibreMapMarker[]) {
  if (!map.hasImage('citizen-marker')) {
    map.addImage('citizen-marker', drawMarker('citizen', '#4f46e5'), { pixelRatio: 2 })
  }
  ;(['green', 'amber', 'red'] as const).forEach((color) => {
    const id = `hospital-${color}`
    if (!map.hasImage(id)) {
      map.addImage(id, drawMarker('hospital', HOSPITAL_COLORS[color]), { pixelRatio: 2 })
    }
  })
  ;(['idle', 'enroute', 'occupied'] as const).forEach((status) => {
    const id = `ambulance-${status}`
    if (!map.hasImage(id)) {
      map.addImage(id, drawMarker('ambulance', AMBULANCE_COLORS[status]), { pixelRatio: 2 })
    }
  })
  markers.forEach((marker) => {
    if (marker.kind === 'hospital' && marker.rank != null) {
      const color = marker.color ?? 'green'
      const id = `hospital-${color}-rank-${marker.rank}`
      if (!map.hasImage(id)) {
        map.addImage(id, drawMarker('hospital', HOSPITAL_COLORS[color], marker.rank), { pixelRatio: 2 })
      }
    }
  })
}

function markerCollection(markers: MapLibreMapMarker[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: markers.map((marker) => ({
      type: 'Feature',
      properties: {
        id: marker.id,
        title: marker.title,
        detail: marker.detail ?? '',
        kind: marker.kind,
        icon: markerIcon(marker),
        rank: marker.rank ?? '',
      },
      geometry: { type: 'Point', coordinates: [marker.lng, marker.lat] },
    })),
  }
}

export const MapLibreMapView = forwardRef<MapLibreMapHandle, MapLibreMapViewProps>(
  function MapLibreMapView(
    {
      center,
      markers,
      routeCoordinates = [],
      className = '',
      fitMarkersOnLoad = false,
      initialZoom = 12,
    },
    ref
  ) {
    const { theme } = useTheme()
    const isDark = theme === 'dark'

    const frameRef = useRef<HTMLDivElement | null>(null)
    const containerRef = useRef<HTMLDivElement | null>(null)
    const mapRef = useRef<Map | null>(null)
    const disposedRef = useRef(false)
    const initialViewRef = useRef({ center, initialZoom })
    const initialStyleRef = useRef(getStreetStyle(isDark))
    const appliedStyleRef = useRef(getStreetStyle(isDark))
    const modeRef = useRef<MapMode>('street')
    const isDarkRef = useRef(isDark)
    const fittedRef = useRef(false)

    const [mapReady, setMapReady] = useState(false)
    const [mode, setMode] = useState<MapMode>('street')
    const [isFullscreen, setIsFullscreen] = useState(false)

    const points = useMemo(() => markerCollection(markers), [markers])
    const route = useMemo<FeatureCollection>(() => ({
      type: 'FeatureCollection',
      features: routeCoordinates.length > 1
        ? [{
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: routeCoordinates.map(([latitude, longitude]) => [longitude, latitude]),
            },
          }]
        : [],
    }), [routeCoordinates])

    const markersRef = useRef(markers)
    const pointsRef = useRef(points)
    const routeRef = useRef(route)

    useEffect(() => {
      markersRef.current = markers
      pointsRef.current = points
      routeRef.current = route
    }, [markers, points, route])

    useEffect(() => {
      isDarkRef.current = isDark
    }, [isDark])

    const setupCustomLayers = useCallback((map: Map) => {
      if (disposedRef.current) return
      ensureMarkerImages(map, markersRef.current)

      const styleLayers = map.getStyle()?.layers ?? []
      const beforeLabels = styleLayers.find((layer) => layer.type === 'symbol')?.id

      if (!map.getSource('citizen-satellite')) {
        map.addSource('citizen-satellite', {
          type: 'raster',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256,
          maxzoom: 19,
          attribution: 'Tiles © Esri, Maxar, Earthstar Geographics, and the GIS User Community',
        })
      }
      if (!map.getLayer('citizen-satellite-layer')) {
        map.addLayer(
          {
            id: 'citizen-satellite-layer',
            type: 'raster',
            source: 'citizen-satellite',
            layout: { visibility: modeRef.current === 'satellite' ? 'visible' : 'none' },
          },
          beforeLabels
        )
      }

      if (!map.getSource('citizen-route')) {
        map.addSource('citizen-route', { type: 'geojson', data: routeRef.current })
      } else {
        (map.getSource('citizen-route') as GeoJSONSource).setData(routeRef.current)
      }

      const routeColor = isDarkRef.current || modeRef.current === 'satellite' ? '#2dd4bf' : '#0f766e'
      if (!map.getLayer('citizen-route-casing')) {
        map.addLayer({
          id: 'citizen-route-casing',
          type: 'line',
          source: 'citizen-route',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': isDarkRef.current || modeRef.current === 'satellite' ? '#0f172a' : '#ffffff',
            'line-width': 8,
            'line-opacity': 0.75,
          },
        })
      }
      if (!map.getLayer('citizen-route-line')) {
        map.addLayer({
          id: 'citizen-route-line',
          type: 'line',
          source: 'citizen-route',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': routeColor, 'line-width': 4.5, 'line-opacity': 0.95 },
        })
      }

      if (!map.getSource('citizen-points')) {
        map.addSource('citizen-points', { type: 'geojson', data: pointsRef.current })
      } else {
        (map.getSource('citizen-points') as GeoJSONSource).setData(pointsRef.current)
      }

      if (!map.getLayer('citizen-point-icons')) {
        map.addLayer({
          id: 'citizen-point-icons',
          type: 'symbol',
          source: 'citizen-points',
          layout: {
            'icon-image': ['get', 'icon'],
            'icon-size': 0.95,
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          },
        })
      }
    }, [])

    // Expose flyToAmbulance() to parent components via ref
    useImperativeHandle(ref, () => ({
      flyToAmbulance() {
        const map = mapRef.current
        if (!map) return
        const ambulance = markersRef.current.find((m) => m.kind === 'ambulance')
        if (!ambulance) return
        map.flyTo({
          center: [ambulance.lng, ambulance.lat],
          zoom: 15,
          speed: 1.4,
          curve: 1.4,
          duration: 1000,
        })
      },
    }), [])

    useEffect(() => {
      const updateFullscreen = () => setIsFullscreen(document.fullscreenElement === frameRef.current)
      document.addEventListener('fullscreenchange', updateFullscreen)
      return () => document.removeEventListener('fullscreenchange', updateFullscreen)
    }, [])

    // Create map once
    useEffect(() => {
      if (!containerRef.current) return
      disposedRef.current = false
      const [latitude, longitude] = initialViewRef.current.center
      const map = new Map({
        container: containerRef.current,
        style: initialStyleRef.current,
        center: [longitude, latitude],
        zoom: initialViewRef.current.initialZoom,
      })
      mapRef.current = map
      map.addControl(new NavigationControl({ showCompass: false }), 'top-right')

      map.once('load', () => {
        if (disposedRef.current) return
        setupCustomLayers(map)
        setMapReady(true)
      })

      map.on('click', 'citizen-point-icons', (event) => {
        const properties = event.features?.[0]?.properties
        if (!properties) return
        const content = document.createElement('div')
        content.style.color = '#0f172a'
        content.style.fontSize = '12px'
        const title = document.createElement('strong')
        title.textContent = String(properties.title)
        content.append(title)
        if (properties.detail) {
          const detail = document.createElement('p')
          detail.style.marginTop = '4px'
          detail.style.color = '#475569'
          detail.textContent = String(properties.detail)
          content.append(detail)
        }
        new Popup({ closeButton: true, maxWidth: '260px' })
          .setLngLat(event.lngLat)
          .setDOMContent(content)
          .addTo(map)
      })
      map.on('mouseenter', 'citizen-point-icons', () => {
        map.getCanvas().style.cursor = 'pointer'
      })
      map.on('mouseleave', 'citizen-point-icons', () => {
        map.getCanvas().style.cursor = ''
      })

      return () => {
        disposedRef.current = true
        map.remove()
        mapRef.current = null
        setMapReady(false)
      }
    }, [setupCustomLayers])

    // Switch street base style ONLY when theme actually changes, then re-attach all layers
    useEffect(() => {
      const map = mapRef.current
      if (!mapReady || !map) return
      const targetStyle = getStreetStyle(isDark)
      if (appliedStyleRef.current === targetStyle) return

      appliedStyleRef.current = targetStyle
      map.once('style.load', () => {
        if (!disposedRef.current) setupCustomLayers(map)
      })
      map.setStyle(targetStyle)
    }, [isDark, mapReady, setupCustomLayers])

    // Switch between Street and Satellite WITHOUT calling setStyle()
    useEffect(() => {
      modeRef.current = mode
      const map = mapRef.current
      if (!mapReady || !map) return

      if (map.getLayer('citizen-satellite-layer')) {
        map.setLayoutProperty(
          'citizen-satellite-layer',
          'visibility',
          mode === 'satellite' ? 'visible' : 'none'
        )
      }
      const useLightStroke = isDarkRef.current || mode === 'satellite'
      if (map.getLayer('citizen-route-line')) {
        map.setPaintProperty('citizen-route-line', 'line-color', useLightStroke ? '#2dd4bf' : '#0f766e')
      }
      if (map.getLayer('citizen-route-casing')) {
        map.setPaintProperty('citizen-route-casing', 'line-color', useLightStroke ? '#0f172a' : '#ffffff')
      }
    }, [mapReady, mode])

    // Keep markers & dynamic ranked icons in sync
    useEffect(() => {
      const map = mapRef.current
      if (!mapReady || !map) return
      ensureMarkerImages(map, markers)
      const source = map.getSource('citizen-points') as GeoJSONSource | undefined
      source?.setData(points)
    }, [mapReady, markers, points])

    // Keep route line in sync
    useEffect(() => {
      if (!mapReady) return
      const source = mapRef.current?.getSource('citizen-route') as GeoJSONSource | undefined
      source?.setData(route)
    }, [mapReady, route])

    // Fit map bounds once markers are loaded
    useEffect(() => {
      if (!mapReady || !fitMarkersOnLoad || fittedRef.current || markers.length < 2) return
      const longitudes = markers.map((marker) => marker.lng)
      const latitudes = markers.map((marker) => marker.lat)
      mapRef.current?.fitBounds(
        [[Math.min(...longitudes), Math.min(...latitudes)], [Math.max(...longitudes), Math.max(...latitudes)]],
        { padding: 52, maxZoom: 15, duration: 500 }
      )
      fittedRef.current = true
    }, [mapReady, fitMarkersOnLoad, markers])

    const toggleFullscreen = async () => {
      if (!frameRef.current) return
      if (document.fullscreenElement === frameRef.current) await document.exitFullscreen()
      else await frameRef.current.requestFullscreen()
    }

    const buttonStyle = (selected: boolean, separated: boolean) => ({
      padding: '7px 11px',
      border: 0,
      borderLeft: separated ? `1px solid ${isDark ? '#334155' : '#d1d5db'}` : 0,
      background: selected ? (isDark ? '#4f46e5' : '#0f172a') : (isDark ? '#0f172a' : '#ffffff'),
      color: selected ? '#ffffff' : (isDark ? '#e2e8f0' : '#334155'),
      fontSize: 12,
      fontWeight: 700,
      cursor: 'pointer',
      whiteSpace: 'nowrap' as const,
    })

    return (
      <div
        ref={frameRef}
        className={`relative h-full min-h-[320px] w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 ${isFullscreen ? 'h-screen w-screen rounded-none' : ''} ${className}`}
      >
        <div ref={containerRef} className="h-full w-full" />
        <div
          role="group"
          aria-label="Map controls"
          className="absolute left-3 top-3 z-10 flex overflow-hidden rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-md"
        >
          <button
            type="button"
            aria-pressed={mode === 'street'}
            style={buttonStyle(mode === 'street', false)}
            onClick={() => setMode('street')}
          >
            Street
          </button>
          <button
            type="button"
            aria-pressed={mode === 'satellite'}
            style={buttonStyle(mode === 'satellite', true)}
            onClick={() => setMode('satellite')}
          >
            Satellite
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Exit full screen map' : 'Open full screen map'}
            title={isFullscreen ? 'Exit full screen' : 'Full screen map'}
            style={{ ...buttonStyle(isFullscreen, true), width: 36, padding: 8, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>
    )
  }
)
