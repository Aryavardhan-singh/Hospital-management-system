import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "../context/ThemeContext";
import { Map, NavigationControl, setWorkerUrl } from "maplibre-gl";
import mapLibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import { Building2, Maximize2, Minimize2, RefreshCw, Truck, X } from "lucide-react";
import { getRoadRoute } from "../lib/osrm";
import { fetchNearbyFacilities } from "../lib/overpass";

setWorkerUrl(mapLibreWorkerUrl);

const JAIPUR_CENTER = { latitude: 26.9124, longitude: 75.7873 };
const EMPTY_FEATURE_COLLECTION = { type: "FeatureCollection", features: [] };
const STREET_STYLE_LIGHT = "https://tiles.openfreemap.org/styles/liberty";
const STREET_STYLE_DARK = "https://tiles.openfreemap.org/styles/dark";

function getStreetStyle(isDark) {
  return isDark ? STREET_STYLE_DARK : STREET_STYLE_LIGHT;
}

function toPointCollection(items) {
  return {
    type: "FeatureCollection",
    features: items.map((item) => ({
      type: "Feature",
      properties: item.properties,
      geometry: { type: "Point", coordinates: [item.longitude, item.latitude] },
    })),
  };
}

function createMapMarkerIcon(kind, fill) {
  const canvas = document.createElement("canvas");
  canvas.width = 48;
  canvas.height = 48;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create map marker icon.");

  context.beginPath();
  context.arc(24, 24, 21, 0, Math.PI * 2);
  context.fillStyle = fill;
  context.fill();
  context.lineWidth = 3;
  context.strokeStyle = "#ffffff";
  context.stroke();

  if (kind === "hospital") {
    context.strokeStyle = "#ffffff";
    context.lineWidth = 4;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(24, 15);
    context.lineTo(24, 33);
    context.moveTo(15, 24);
    context.lineTo(33, 24);
    context.stroke();
  } else {
    context.fillStyle = "#ffffff";
    context.beginPath();
    context.roundRect(10, 18, 19, 13, 2);
    context.moveTo(29, 21);
    context.lineTo(35, 21);
    context.lineTo(39, 26);
    context.lineTo(39, 31);
    context.lineTo(29, 31);
    context.closePath();
    context.fill();
    context.fillStyle = fill;
    context.beginPath();
    context.arc(18, 32, 3, 0, Math.PI * 2);
    context.arc(33, 32, 3, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = fill;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(18, 21);
    context.lineTo(18, 28);
    context.moveTo(14.5, 24.5);
    context.lineTo(21.5, 24.5);
    context.stroke();
  }

  return context.getImageData(0, 0, canvas.width, canvas.height);
}

function ensureImages(map) {
  const images = [
    ["hospital-available", "hospital", "#0f766e"],
    ["hospital-busy", "hospital", "#d97706"],
    ["hospital-critical", "hospital", "#e11d48"],
    ["facility-marker", "hospital", "#ea580c"],
    ["ambulance-idle", "ambulance", "#475569"],
    ["ambulance-enroute", "ambulance", "#2563eb"],
    ["ambulance-occupied", "ambulance", "#ea580c"],
  ];
  for (const [id, kind, color] of images) {
    if (!map.hasImage(id)) {
      map.addImage(id, createMapMarkerIcon(kind, color), { pixelRatio: 2 });
    }
  }
}

function distanceMetres(first, second) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDelta = radians(second.latitude - first.latitude);
  const longitudeDelta = radians(second.longitude - first.longitude);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(first.latitude)) *
      Math.cos(radians(second.latitude)) *
      Math.sin(longitudeDelta / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function circleFeatureCollection(items, radiusForItem, color) {
  return {
    type: "FeatureCollection",
    features: items.map((item) => {
      const radius = radiusForItem(item);
      const coordinates = Array.from({ length: 65 }, (_, index) => {
        const angle = (index / 64) * 2 * Math.PI;
        const latitudeOffset = (radius / 111_320) * Math.cos(angle);
        const longitudeOffset =
          (radius / (111_320 * Math.cos((item.lat * Math.PI) / 180))) * Math.sin(angle);
        return [item.lng + longitudeOffset, item.lat + latitudeOffset];
      });
      return {
        type: "Feature",
        properties: { id: item.id, name: item.name ?? item.id, color },
        geometry: { type: "Polygon", coordinates: [coordinates] },
      };
    }),
  };
}

function accuracyCircleGeoJSON(userLocation) {
  if (!userLocation?.accuracy || userLocation.accuracy <= 0) {
    return EMPTY_FEATURE_COLLECTION;
  }
  const r = userLocation.accuracy;
  const lat = userLocation.latitude;
  const lng = userLocation.longitude;
  const steps = 64;
  const coords = Array.from({ length: steps + 1 }, (_, i) => {
    const angle = (i / steps) * 2 * Math.PI;
    const dLat = (r / 111320) * Math.cos(angle);
    const dLng = (r / (111320 * Math.cos((lat * Math.PI) / 180))) * Math.sin(angle);
    return [lng + dLng, lat + dLat];
  });
  return {
    type: "FeatureCollection",
    features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [coords] } }],
  };
}

export default function EmergencyMap({
  hospitals,
  ambulances,
  updateAmbulance,
  isConfigured,
  isLive,
  isUsingMockData,
  selectedAmbulanceId,
  trafficZones = [],
  incidentHotspots = [],
  onSelectAmbulance,
  onDispatchToHospital,
  onRefreshAvailability,
  dispatchingAmbulanceId,
}) {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const mapFrameRef = useRef(null);
  const mapContainer = useRef(null);
  const mapRef = useRef(null);
  const disposedRef = useRef(false);
  const trackingWatchRef = useRef(null);
  const lastGpsWriteRef = useRef(null);
  const locationTimerRef = useRef(null);
  const modeRef = useRef("street");
  const isDarkRef = useRef(isDark);
  const initialStyleRef = useRef(getStreetStyle(isDark));
  const appliedStyleRef = useRef(getStreetStyle(isDark));

  const [mapReady, setMapReady] = useState(false);
  const [mode, setMode] = useState("street");
  const [userLocation, setUserLocation] = useState(null);
  const [locationStatus, setLocationStatus] = useState("requesting");
  const [locationError, setLocationError] = useState("");
  const [osmFacilities, setOsmFacilities] = useState([]);
  const [facilityStatus, setFacilityStatus] = useState("loading");
  const [facilityError, setFacilityError] = useState("");
  const [refreshSequence, setRefreshSequence] = useState(0);
  const [selectedFacility, setSelectedFacility] = useState(null);
  const [route, setRoute] = useState(null);
  const [trackingAmbulanceId, setTrackingAmbulanceId] = useState("");
  const [isTracking, setIsTracking] = useState(false);
  const [trackingError, setTrackingError] = useState("");
  const [facilityPanelOpen, setFacilityPanelOpen] = useState(false);
  const [gpsPanelOpen, setGpsPanelOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [dispatchTargetAmbulanceId, setDispatchTargetAmbulanceId] = useState("");

  useEffect(() => {
    isDarkRef.current = isDark;
  }, [isDark]);

  useEffect(() => {
    const updateFullscreenState = () => {
      setIsFullscreen(document.fullscreenElement === mapFrameRef.current);
    };
    document.addEventListener("fullscreenchange", updateFullscreenState);
    return () => document.removeEventListener("fullscreenchange", updateFullscreenState);
  }, []);

  const facilities = useMemo(
    () => [
      ...hospitals.map((hospital) => ({
        id: `network:${hospital.id}`,
        name: hospital.name,
        category: "network hospital",
        latitude: hospital.lat,
        longitude: hospital.lng,
        source: "network",
        icon: hospital.occupied_beds / Math.max(1, hospital.total_beds) >= 0.9
          ? "hospital-critical"
          : hospital.occupied_beds / Math.max(1, hospital.total_beds) >= 0.7
            ? "hospital-busy"
            : "hospital-available",
      })),
      ...osmFacilities.map((facility) => ({
        ...facility,
        source: "osm",
        icon: facility.category === "ambulance_station" ? "ambulance-idle" : "facility-marker",
      })),
    ],
    [hospitals, osmFacilities]
  );

  const facilityGeoJSON = useMemo(
    () =>
      toPointCollection(
        facilities.map((facility) => ({
          latitude: facility.latitude,
          longitude: facility.longitude,
          properties: {
            id: facility.id,
            name: facility.name,
            category: facility.category,
            source: facility.source,
            icon: facility.icon,
          },
        }))
      ),
    [facilities]
  );

  const ambulanceGeoJSON = useMemo(
    () =>
      toPointCollection(
        ambulances.map((ambulance) => ({
          latitude: ambulance.lat,
          longitude: ambulance.lng,
          properties: {
            id: ambulance.id,
            status: ambulance.status,
            icon: `ambulance-${ambulance.status}`,
          },
        }))
      ),
    [ambulances]
  );

  const trafficGeoJSON = useMemo(
    () => circleFeatureCollection(trafficZones, (zone) => zone.radiusKm * 1000),
    [trafficZones]
  );

  const incidentGeoJSON = useMemo(
    () => circleFeatureCollection(incidentHotspots, (hotspot) => hotspot.radiusMeters),
    [incidentHotspots]
  );

  const userLocationGeoJSON = useMemo(
    () =>
      userLocation
        ? toPointCollection([
            {
              latitude: userLocation.latitude,
              longitude: userLocation.longitude,
              properties: { name: "Your location" },
            },
          ])
        : EMPTY_FEATURE_COLLECTION,
    [userLocation]
  );

  const userAccuracyGeoJSON = useMemo(
    () => accuracyCircleGeoJSON(userLocation),
    [userLocation]
  );

  const activeRoute = route?.facilityId === selectedFacility?.id ? route : null;

  const routeGeoJSON = useMemo(() => {
    const coordinates = activeRoute?.result.geometryCoordinates;
    if (!coordinates?.length) return EMPTY_FEATURE_COLLECTION;

    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {},
          geometry: {
            type: "LineString",
            coordinates: coordinates.map(([latitude, longitude]) => [longitude, latitude]),
          },
        },
      ],
    };
  }, [activeRoute]);

  // Data refs so setupCustomLayers always restores the latest data after a style change
  const facilityGeoJSONRef = useRef(facilityGeoJSON);
  const ambulanceGeoJSONRef = useRef(ambulanceGeoJSON);
  const trafficGeoJSONRef = useRef(trafficGeoJSON);
  const incidentGeoJSONRef = useRef(incidentGeoJSON);
  const userLocationGeoJSONRef = useRef(userLocationGeoJSON);
  const userAccuracyGeoJSONRef = useRef(userAccuracyGeoJSON);
  const routeGeoJSONRef = useRef(routeGeoJSON);

  useEffect(() => {
    facilityGeoJSONRef.current = facilityGeoJSON;
    ambulanceGeoJSONRef.current = ambulanceGeoJSON;
    trafficGeoJSONRef.current = trafficGeoJSON;
    incidentGeoJSONRef.current = incidentGeoJSON;
    userLocationGeoJSONRef.current = userLocationGeoJSON;
    userAccuracyGeoJSONRef.current = userAccuracyGeoJSON;
    routeGeoJSONRef.current = routeGeoJSON;
  }, [
    facilityGeoJSON,
    ambulanceGeoJSON,
    trafficGeoJSON,
    incidentGeoJSON,
    userLocationGeoJSON,
    userAccuracyGeoJSON,
    routeGeoJSON,
  ]);

  const setupCustomLayers = useCallback((map) => {
    if (disposedRef.current) return;
    ensureImages(map);

    const styleLayers = map.getStyle()?.layers ?? [];
    const firstSymbolLayer = styleLayers.find((layer) => layer.type === "symbol")?.id;
    const useLightText = isDarkRef.current || modeRef.current === "satellite";
    const textColor = useLightText ? "#f8fafc" : "#0f172a";
    const haloColor = useLightText ? "#0f172a" : "#ffffff";
    const routeColor = useLightText ? "#2dd4bf" : "#0f766e";

    if (!map.getSource("esri-satellite")) {
      map.addSource("esri-satellite", {
        type: "raster",
        tiles: [
          "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: "Tiles © Esri, Maxar, Earthstar Geographics, and the GIS User Community",
      });
    }
    if (!map.getLayer("esri-satellite-layer")) {
      map.addLayer(
        {
          id: "esri-satellite-layer",
          type: "raster",
          source: "esri-satellite",
          paint: { "raster-opacity": 1 },
          layout: { visibility: modeRef.current === "satellite" ? "visible" : "none" },
        },
        firstSymbolLayer
      );
    }

    const setOrAddSource = (id, data) => {
      if (!map.getSource(id)) {
        map.addSource(id, { type: "geojson", data });
      } else {
        map.getSource(id).setData(data);
      }
    };

    setOrAddSource("traffic-zones", trafficGeoJSONRef.current);
    if (!map.getLayer("traffic-zone-fill")) {
      map.addLayer({
        id: "traffic-zone-fill",
        type: "fill",
        source: "traffic-zones",
        paint: { "fill-color": "#f59e0b", "fill-opacity": 0.22 },
      });
    }
    if (!map.getLayer("traffic-zone-outline")) {
      map.addLayer({
        id: "traffic-zone-outline",
        type: "line",
        source: "traffic-zones",
        paint: { "line-color": "#d97706", "line-width": 2, "line-dasharray": [2, 2] },
      });
    }

    setOrAddSource("incident-hotspots", incidentGeoJSONRef.current);
    if (!map.getLayer("incident-hotspot-fill")) {
      map.addLayer({
        id: "incident-hotspot-fill",
        type: "fill",
        source: "incident-hotspots",
        paint: { "fill-color": "#f43f5e", "fill-opacity": 0.22 },
      });
    }
    if (!map.getLayer("incident-hotspot-outline")) {
      map.addLayer({
        id: "incident-hotspot-outline",
        type: "line",
        source: "incident-hotspots",
        paint: { "line-color": "#e11d48", "line-width": 2, "line-dasharray": [2, 2] },
      });
    }

    setOrAddSource("selected-route", routeGeoJSONRef.current);
    if (!map.getLayer("selected-route-line")) {
      map.addLayer({
        id: "selected-route-line",
        type: "line",
        source: "selected-route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": routeColor, "line-width": 4.5, "line-opacity": 0.95 },
      });
    }

    setOrAddSource("user-accuracy", userAccuracyGeoJSONRef.current);
    if (!map.getLayer("user-accuracy-circle")) {
      map.addLayer({
        id: "user-accuracy-circle",
        type: "fill",
        source: "user-accuracy",
        paint: { "fill-color": "#0f766e", "fill-opacity": 0.14 },
      });
    }
    if (!map.getLayer("user-accuracy-outline")) {
      map.addLayer({
        id: "user-accuracy-outline",
        type: "line",
        source: "user-accuracy",
        paint: { "line-color": "#14b8a6", "line-width": 1.5, "line-opacity": 0.7 },
      });
    }

    setOrAddSource("facility-points", facilityGeoJSONRef.current);
    if (!map.getLayer("facility-markers")) {
      map.addLayer({
        id: "facility-markers",
        type: "symbol",
        source: "facility-points",
        layout: {
          "icon-image": ["get", "icon"],
          "icon-size": 0.76,
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "text-field": ["get", "name"],
          "text-size": 10.5,
          "text-offset": [0, 1.6],
          "text-anchor": "top",
          "text-allow-overlap": false,
          "text-ignore-placement": false,
          "text-max-width": 9,
        },
        paint: {
          "text-color": textColor,
          "text-halo-color": haloColor,
          "text-halo-width": 1.5,
        },
      });
    }

    setOrAddSource("ambulance-points", ambulanceGeoJSONRef.current);
    if (!map.getLayer("ambulance-markers")) {
      map.addLayer({
        id: "ambulance-markers",
        type: "symbol",
        source: "ambulance-points",
        layout: {
          "icon-image": ["get", "icon"],
          "icon-size": 0.84,
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "text-field": ["concat", ["get", "id"], " (", ["get", "status"], ")"],
          "text-size": 10,
          "text-offset": [0, 1.65],
          "text-anchor": "top",
          "text-allow-overlap": true,
          "text-ignore-placement": true,
        },
        paint: {
          "text-color": textColor,
          "text-halo-color": haloColor,
          "text-halo-width": 1.5,
        },
      });
    }

    setOrAddSource("user-location", userLocationGeoJSONRef.current);
    if (!map.getLayer("user-location-marker")) {
      map.addLayer({
        id: "user-location-marker",
        type: "circle",
        source: "user-location",
        paint: {
          "circle-radius": 9,
          "circle-color": "#0f766e",
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 3,
        },
      });
    }
  }, []);

  const searchLatitude = userLocation?.latitude ?? JAIPUR_CENTER.latitude;
  const searchLongitude = userLocation?.longitude ?? JAIPUR_CENTER.longitude;

  const requestLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setLocationStatus("unavailable");
      setLocationError("This browser does not support location access.");
      return;
    }

    if (locationTimerRef.current !== null) window.clearTimeout(locationTimerRef.current);
    setLocationStatus("requesting");
    setLocationError("");
    locationTimerRef.current = window.setTimeout(() => {
      setLocationStatus((status) => (status === "requesting" ? "denied" : status));
      setLocationError("GPS permission is taking too long. Allow location access or use the Jaipur center reference.");
    }, 15_000);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (locationTimerRef.current !== null) window.clearTimeout(locationTimerRef.current);
        locationTimerRef.current = null;
        setUserLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy ?? null,
        });
        setLocationStatus("ready");
        setFacilityStatus("loading");
        setLocationError("");
        mapRef.current?.easeTo({
          center: [position.coords.longitude, position.coords.latitude],
          zoom: 14,
          duration: 700,
        });
      },
      (error) => {
        if (locationTimerRef.current !== null) window.clearTimeout(locationTimerRef.current);
        locationTimerRef.current = null;
        setLocationStatus("denied");
        setLocationError(error.message || "Location permission was denied.");
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 }
    );
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    fetchNearbyFacilities(searchLatitude, searchLongitude, 12_000, controller.signal)
      .then((result) => {
        setOsmFacilities(result);
        setFacilityStatus("ready");
        setFacilityError("");
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        setFacilityStatus("error");
        setFacilityError(`${error.message || "OpenStreetMap facility search is unavailable."} Supabase network hospitals are still shown.`);
      });

    return () => controller.abort();
  }, [searchLatitude, searchLongitude, refreshSequence]);

  // Create map once
  useEffect(() => {
    if (!mapContainer.current) return;
    disposedRef.current = false;
    const map = new Map({
      container: mapContainer.current,
      style: initialStyleRef.current,
      center: [JAIPUR_CENTER.longitude, JAIPUR_CENTER.latitude],
      zoom: 12,
    });

    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");

    map.once("load", () => {
      if (disposedRef.current) return;
      setupCustomLayers(map);
      setMapReady(true);
      requestLocation();
    });

    map.on("click", "facility-markers", (event) => {
      const properties = event.features?.[0]?.properties;
      if (!properties) return;
      onSelectAmbulance?.(null);
      setSelectedFacility({
        id: String(properties.id),
        name: String(properties.name),
        category: String(properties.category),
        source: String(properties.source),
        latitude: event.lngLat.lat,
        longitude: event.lngLat.lng,
      });
    });
    map.on("click", "ambulance-markers", (event) => {
      const ambulanceId = event.features?.[0]?.properties?.id;
      if (ambulanceId) {
        const id = String(ambulanceId);
        setSelectedFacility(null);
        setTrackingAmbulanceId(id);
        onSelectAmbulance?.(id);
      }
    });
    map.on("mouseenter", "facility-markers", () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", "facility-markers", () => {
      map.getCanvas().style.cursor = "";
    });
    map.on("mouseenter", "ambulance-markers", () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", "ambulance-markers", () => {
      map.getCanvas().style.cursor = "";
    });

    return () => {
      disposedRef.current = true;
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [requestLocation, onSelectAmbulance, setupCustomLayers]);

  // Switch Street base style ONLY when theme actually changes, then re-attach all custom layers
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const targetStyle = getStreetStyle(isDark);
    if (appliedStyleRef.current === targetStyle) return;

    appliedStyleRef.current = targetStyle;
    map.once("style.load", () => {
      if (!disposedRef.current) setupCustomLayers(map);
    });
    map.setStyle(targetStyle);
  }, [isDark, mapReady, setupCustomLayers]);

  // Switch between Street and Satellite WITHOUT calling setStyle()
  useEffect(() => {
    modeRef.current = mode;
    const map = mapRef.current;
    if (!mapReady || !map) return;

    if (map.getLayer("esri-satellite-layer")) {
      map.setLayoutProperty(
        "esri-satellite-layer",
        "visibility",
        mode === "satellite" ? "visible" : "none"
      );
    }

    const useLightText = isDarkRef.current || mode === "satellite";
    const textColor = useLightText ? "#f8fafc" : "#0f172a";
    const haloColor = useLightText ? "#0f172a" : "#ffffff";
    const routeColor = useLightText ? "#2dd4bf" : "#0f766e";

    for (const layerId of ["facility-markers", "ambulance-markers"]) {
      if (map.getLayer(layerId)) {
        map.setPaintProperty(layerId, "text-color", textColor);
        map.setPaintProperty(layerId, "text-halo-color", haloColor);
      }
    }
    if (map.getLayer("selected-route-line")) {
      map.setPaintProperty(map.getLayer("selected-route-line").id, "line-color", routeColor);
    }
  }, [mode, mapReady]);

  // Live data sync effects
  useEffect(() => {
    if (!mapReady) return;
    mapRef.current?.getSource("facility-points")?.setData(facilityGeoJSON);
  }, [facilityGeoJSON, mapReady]);

  useEffect(() => {
    if (!mapReady) return;
    mapRef.current?.getSource("ambulance-points")?.setData(ambulanceGeoJSON);
  }, [ambulanceGeoJSON, mapReady]);

  useEffect(() => {
    if (!mapReady) return;
    mapRef.current?.getSource("traffic-zones")?.setData(trafficGeoJSON);
  }, [mapReady, trafficGeoJSON]);

  useEffect(() => {
    if (!mapReady) return;
    mapRef.current?.getSource("incident-hotspots")?.setData(incidentGeoJSON);
  }, [mapReady, incidentGeoJSON]);

  useEffect(() => {
    if (!mapReady) return;
    mapRef.current?.getSource("user-location")?.setData(userLocationGeoJSON);
    mapRef.current?.getSource("user-accuracy")?.setData(userAccuracyGeoJSON);
  }, [userLocationGeoJSON, userAccuracyGeoJSON, mapReady]);

  useEffect(() => {
    if (!mapReady) return;
    mapRef.current?.getSource("selected-route")?.setData(routeGeoJSON);
  }, [mapReady, routeGeoJSON]);

  const selectedAmbulance = useMemo(
    () => ambulances.find((ambulance) => ambulance.id === selectedAmbulanceId),
    [ambulances, selectedAmbulanceId]
  );
  const idleAmbulances = useMemo(
    () => ambulances.filter((ambulance) => ambulance.status === "idle"),
    [ambulances]
  );
  const dispatchTargetId =
    idleAmbulances.find((ambulance) => ambulance.id === dispatchTargetAmbulanceId)?.id ??
    idleAmbulances.find((ambulance) => ambulance.id === selectedAmbulanceId)?.id ??
    idleAmbulances[0]?.id ??
    "";
  const selectedNetworkHospital = selectedFacility?.source === "network"
    ? hospitals.find((hospital) => `network:${hospital.id}` === selectedFacility.id) ?? null
    : null;

  useEffect(() => {
    if (!mapReady || !selectedAmbulance) return;
    mapRef.current?.flyTo({
      center: [selectedAmbulance.lng, selectedAmbulance.lat],
      zoom: 14,
      duration: 700,
    });
  }, [mapReady, selectedAmbulance]);

  const routeOrigin = userLocation ?? (locationStatus === "fallback" ? JAIPUR_CENTER : null);
  const originLatitude = routeOrigin?.latitude;
  const originLongitude = routeOrigin?.longitude;
  const destinationId = selectedFacility?.id;
  const destinationLatitude = selectedFacility?.latitude;
  const destinationLongitude = selectedFacility?.longitude;

  useEffect(() => {
    if (
      originLatitude == null ||
      originLongitude == null ||
      destinationId == null ||
      destinationLatitude == null ||
      destinationLongitude == null
    ) return undefined;

    let cancelled = false;
    getRoadRoute(
      [originLatitude, originLongitude],
      [destinationLatitude, destinationLongitude]
    ).then((result) => {
      if (!cancelled) setRoute({ facilityId: destinationId, result });
    });

    return () => {
      cancelled = true;
    };
  }, [originLatitude, originLongitude, destinationId, destinationLatitude, destinationLongitude]);

  const refreshFacilities = () => {
    setFacilityStatus("loading");
    setFacilityError("");
    setRefreshSequence((previous) => previous + 1);
  };

  const toggleFullscreen = async () => {
    if (!mapFrameRef.current) return;
    if (document.fullscreenElement === mapFrameRef.current) {
      await document.exitFullscreen();
      return;
    }
    await mapFrameRef.current.requestFullscreen();
  };

  const trackingId = trackingAmbulanceId || ambulances[0]?.id || "";
  const canWriteGps = isConfigured && isLive && !isUsingMockData;

  const stopGpsSharing = useCallback(() => {
    if (trackingWatchRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(trackingWatchRef.current);
    }
    trackingWatchRef.current = null;
    setIsTracking(false);
  }, []);

  const startGpsSharing = () => {
    if (!canWriteGps) {
      setTrackingError("Live ambulance GPS requires a connected Supabase project with persisted ambulance records.");
      return;
    }
    if (!trackingId) {
      setTrackingError("No ambulance is available to track.");
      return;
    }
    if (!navigator.geolocation) {
      setTrackingError("This browser does not support location sharing.");
      return;
    }

    setTrackingError("");
    lastGpsWriteRef.current = null;
    trackingWatchRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const nextPosition = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
        const now = Date.now();
        const previous = lastGpsWriteRef.current;
        if (
          previous &&
          now - previous.updatedAt < 15_000 &&
          distanceMetres(previous, nextPosition) < 25
        ) {
          return;
        }

        lastGpsWriteRef.current = { ...nextPosition, updatedAt: now };
        void updateAmbulance(trackingId, {
          lat: nextPosition.latitude,
          lng: nextPosition.longitude,
        }).catch((error) => {
          setTrackingError(error.message || "Ambulance GPS could not be saved.");
          stopGpsSharing();
        });
      },
      (error) => {
        setTrackingError(error.message || "Could not read the driver's location.");
        stopGpsSharing();
      },
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 15_000 }
    );
    setIsTracking(true);
  };

  useEffect(
    () => () => {
      if (locationTimerRef.current !== null) window.clearTimeout(locationTimerRef.current);
      if (trackingWatchRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(trackingWatchRef.current);
      }
    },
    []
  );

  const selectFacility = (facility) => {
    setSelectedFacility(facility);
    mapRef.current?.easeTo({
      center: [facility.longitude, facility.latitude],
      zoom: 14,
      duration: 500,
    });
  };

  const useJaipurCenter = () => {
    setUserLocation(null);
    setLocationStatus("fallback");
    setLocationError("Using Jaipur city center as a reference, not your device GPS.");
    mapRef.current?.easeTo({
      center: [JAIPUR_CENTER.longitude, JAIPUR_CENTER.latitude],
      zoom: 12,
      duration: 700,
    });
  };

  const modeButtonStyle = (selected, separated = false) => ({
    padding: "8px 12px",
    border: 0,
    borderLeft: separated ? `1px solid ${isDark ? "#334155" : "#d1d5db"}` : 0,
    background: selected ? (isDark ? "#4f46e5" : "#0f172a") : (isDark ? "#0f172a" : "#ffffff"),
    color: selected ? "#ffffff" : (isDark ? "#e2e8f0" : "#334155"),
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
    whiteSpace: "nowrap",
  });

  return (
    <div
      ref={mapFrameRef}
      className={`relative h-full min-h-[560px] w-full overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-100 ${isFullscreen ? "h-screen w-screen rounded-none" : "rounded-3xl"}`}
    >
      <div ref={mapContainer} className="h-full w-full" />

      <div
        role="group"
        aria-label="Map style"
        className="absolute left-3 top-3 z-10 flex overflow-hidden rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-md"
      >
        <button type="button" aria-pressed={mode === "street"} style={modeButtonStyle(mode === "street")} onClick={() => setMode("street")}>
          Street
        </button>
        <button type="button" aria-pressed={mode === "satellite"} style={modeButtonStyle(mode === "satellite", true)} onClick={() => setMode("satellite")}>
          Satellite
        </button>
        <button
          type="button"
          onClick={() => void toggleFullscreen()}
          aria-label={isFullscreen ? "Exit full screen map" : "Open full screen map"}
          title={isFullscreen ? "Exit full screen" : "Full screen map"}
          style={{ ...modeButtonStyle(isFullscreen, true), width: 36, padding: 8, display: "inline-flex", alignItems: "center", justifyContent: "center" }}
        >
          {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
      </div>

      <div className="absolute right-3 top-[68px] z-10 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={requestLocation}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 px-3 py-2 text-xs font-bold shadow-md hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          {locationStatus === "requesting" ? "Requesting GPS..." : "My location"}
        </button>
        <button
          type="button"
          onClick={useJaipurCenter}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 px-3 py-2 text-xs font-bold shadow-md hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          Jaipur center
        </button>
        <button
          type="button"
          onClick={refreshFacilities}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 px-3 py-2 text-xs font-bold shadow-md hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          Search nearby
        </button>
      </div>

      <div className="absolute right-3 top-[116px] z-10">
        {isTracking ? (
          <button type="button" onClick={stopGpsSharing} className="rounded-lg bg-rose-700 px-3 py-2 text-xs font-bold text-white shadow-md hover:bg-rose-800">
            Stop GPS sharing
          </button>
        ) : (
          <button type="button" onClick={() => setGpsPanelOpen((open) => !open)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 px-3 py-2 text-xs font-bold shadow-md hover:bg-slate-50 dark:hover:bg-slate-800" aria-expanded={gpsPanelOpen}>
            Share GPS
          </button>
        )}

        {gpsPanelOpen && !isTracking && (
          <section className="absolute right-0 top-11 w-[min(280px,calc(100vw-1.5rem))] rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-100 p-3 shadow-xl backdrop-blur-sm">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-extrabold">Ambulance GPS</h2>
              <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-slate-600" aria-label="GPS sharing inactive" />
            </div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300" htmlFor="tracking-ambulance">
              Vehicle
            </label>
            <select
              id="tracking-ambulance"
              value={trackingId}
              onChange={(event) => setTrackingAmbulanceId(event.target.value)}
              disabled={ambulances.length === 0}
              className="mb-2 h-9 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 text-xs font-medium"
            >
              {ambulances.length === 0 && <option value="">No ambulance records</option>}
              {ambulances.map((ambulance) => (
                <option key={ambulance.id} value={ambulance.id}>{ambulance.id} · {ambulance.status}</option>
              ))}
            </select>
            <button type="button" onClick={startGpsSharing} disabled={!canWriteGps || !trackingId} className="w-full rounded-md bg-teal-700 px-3 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-400">
              Start GPS sharing
            </button>
            <p className="mt-2 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
              {canWriteGps ? "Location updates sync through Supabase Realtime. Driver identity is not authenticated in this demo." : "Connect live Supabase data with persisted ambulance records to enable GPS writes."}
            </p>
            {trackingError && <p role="alert" className="mt-2 rounded-md bg-rose-50 dark:bg-rose-950/50 p-2 text-[11px] text-rose-800 dark:text-rose-200">{trackingError}</p>}
          </section>
        )}
      </div>

      <section className="absolute bottom-3 left-3 z-10 w-[min(320px,calc(100vw-1.5rem))] overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-100 shadow-xl backdrop-blur-sm">
        <button
          type="button"
          onClick={() => setFacilityPanelOpen((open) => !open)}
          aria-expanded={facilityPanelOpen}
          className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left"
        >
          <span className="min-w-0">
            <span className="block text-xs font-extrabold">Facilities · {facilities.length}</span>
            <span className="block truncate text-[10px] text-slate-500 dark:text-slate-400">
              {selectedFacility && activeRoute
                ? `${selectedFacility.name} · ${activeRoute.result.distanceKm.toFixed(1)} km · ${Math.max(1, Math.round(activeRoute.result.durationMinutes))} min`
                : `${hospitals.length} network hospitals · ${osmFacilities.length} OSM results`}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {!isLive || isUsingMockData ? <span className="rounded-full bg-amber-100 dark:bg-amber-900/40 px-2 py-1 text-[9px] font-bold text-amber-900 dark:text-amber-300">DEMO</span> : null}
            <span aria-hidden="true" className="text-sm text-slate-500 dark:text-slate-400">{facilityPanelOpen ? "−" : "+"}</span>
          </span>
        </button>

        {facilityPanelOpen && (
          <div className="border-t border-slate-200 dark:border-slate-700">
            {locationError && (
              <p className="border-b border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200">
                {locationError}
              </p>
            )}
            {facilityError && (
              <p role="alert" className="border-b border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200">
                OpenStreetMap discovery is unavailable; saved network hospitals are still shown.
              </p>
            )}

            <div className="max-h-[24vh] overflow-y-auto p-2">
              {facilities.slice(0, 12).map((facility) => (
                <button
                  key={facility.id}
                  type="button"
                  onClick={() => selectFacility(facility)}
                  className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 ${selectedFacility?.id === facility.id ? "bg-teal-50 dark:bg-teal-950/50" : ""}`}
                >
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${facility.source === "network" ? "bg-blue-600" : "bg-orange-500"}`} />
                  <span className="min-w-0 flex-1 truncate text-xs font-semibold">{facility.name}</span>
                  <span className="shrink-0 text-[10px] capitalize text-slate-500 dark:text-slate-400">{facility.category.replaceAll("_", " ")}</span>
                </button>
              ))}
              {facilityStatus === "loading" && <p className="px-2 py-2 text-[10px] text-slate-500 dark:text-slate-400">Searching nearby OpenStreetMap facilities...</p>}
              {facilityStatus === "ready" && facilities.length === 0 && (
                <p className="px-2 py-3 text-xs text-slate-500 dark:text-slate-400">No facilities found in the search radius.</p>
              )}
            </div>

            {selectedFacility && (
              <div className="border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2.5 text-xs">
                <div className="font-bold">Route to {selectedFacility.name}</div>
                {!routeOrigin && <p className="mt-1 text-slate-500 dark:text-slate-400">Allow location access or select Jaipur center to calculate a route.</p>}
                {routeOrigin && !activeRoute && <p className="mt-1 text-slate-500 dark:text-slate-400">Calculating OSRM road route...</p>}
                {activeRoute && (
                  <p className="mt-1 text-slate-600 dark:text-slate-300">
                    {activeRoute.result.distanceKm.toFixed(1)} km · {Math.max(1, Math.round(activeRoute.result.durationMinutes))} min · {activeRoute.result.isRoadRoute ? "OSRM road route" : "straight-line estimate"}
                  </p>
                )}
                {locationStatus === "fallback" && activeRoute && <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Origin is the Jaipur city-center reference, not device GPS.</p>}
              </div>
            )}
          </div>
        )}
      </section>

      {(selectedFacility || selectedAmbulance) && (
        <section
          aria-label={selectedFacility ? `${selectedFacility.name} details` : `${selectedAmbulance.id} details`}
          className="absolute bottom-3 right-3 z-10 max-h-[52vh] w-[min(360px,calc(100vw-1.5rem))] overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-100 p-3 shadow-xl backdrop-blur-sm"
        >
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              {selectedFacility ? <Building2 className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" /> : <Truck className="h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-400" />}
              <div className="min-w-0">
                <h2 className="truncate text-sm font-extrabold">
                  {selectedFacility?.name ?? selectedAmbulance.id}
                </h2>
                <p className="text-[10px] capitalize text-slate-500 dark:text-slate-400">
                  {selectedFacility?.category ?? `${selectedAmbulance.status} ambulance`}
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Close map details"
              onClick={() => {
                setSelectedFacility(null);
                onSelectAmbulance?.(null);
              }}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {selectedNetworkHospital ? (
            <>
              <div className="mb-3 grid grid-cols-2 gap-2">
                <div className="rounded-md bg-slate-50 dark:bg-slate-800 p-2">
                  <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">General beds</p>
                  <p className="mt-0.5 text-sm font-extrabold text-slate-800 dark:text-slate-100">
                    {Math.max(0, selectedNetworkHospital.total_beds - selectedNetworkHospital.occupied_beds)} available
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">of {selectedNetworkHospital.total_beds}</p>
                </div>
                <div className="rounded-md bg-slate-50 dark:bg-slate-800 p-2">
                  <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">ICU beds</p>
                  <p className="mt-0.5 text-sm font-extrabold text-slate-800 dark:text-slate-100">{selectedNetworkHospital.icuBedsAvailable} available</p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">of {selectedNetworkHospital.icuBedsTotal}</p>
                </div>
                <div className="rounded-md bg-slate-50 dark:bg-slate-800 p-2">
                  <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Ventilators</p>
                  <p className="mt-0.5 text-sm font-extrabold text-slate-800 dark:text-slate-100">{selectedNetworkHospital.ventilatorsAvailable} available</p>
                </div>
                <div className="rounded-md bg-slate-50 dark:bg-slate-800 p-2">
                  <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Oxygen</p>
                  <p className="mt-0.5 text-sm font-extrabold capitalize text-slate-800 dark:text-slate-100">{selectedNetworkHospital.oxygenStatus}</p>
                </div>
              </div>
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-[10px] text-slate-500 dark:text-slate-400">Availability from current network data</span>
                <button
                  type="button"
                  onClick={() => void onRefreshAvailability?.()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-[10px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="h-3 w-3" /> Refresh
                </button>
              </div>
              {idleAmbulances.length > 0 ? (
                <div className="flex gap-2">
                  <select
                    aria-label="Choose an idle ambulance"
                    value={dispatchTargetId}
                    onChange={(event) => setDispatchTargetAmbulanceId(event.target.value)}
                    className="h-9 min-w-0 flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 text-xs font-medium"
                  >
                    {idleAmbulances.map((ambulance) => (
                      <option key={ambulance.id} value={ambulance.id}>{ambulance.id} · idle</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!dispatchTargetId || dispatchingAmbulanceId === dispatchTargetId}
                    onClick={() => void onDispatchToHospital?.(dispatchTargetId, selectedNetworkHospital.id)}
                    className="inline-flex shrink-0 items-center justify-center gap-1 rounded-md bg-teal-700 px-3 py-2 text-xs font-extrabold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                  >
                    <Truck className="h-3.5 w-3.5" />
                    {dispatchingAmbulanceId === dispatchTargetId ? "Dispatching..." : "Dispatch here"}
                  </button>
                </div>
              ) : (
                <p className="rounded-md bg-amber-50 dark:bg-amber-950/50 px-2.5 py-2 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                  No idle ambulances are available to dispatch.
                </p>
              )}
            </>
          ) : selectedFacility ? (
            <p className="rounded-md bg-amber-50 dark:bg-amber-950/50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-900 dark:text-amber-200">
              No live bed or resource availability is reported for this OpenStreetMap facility. Dispatch destinations require a network hospital record.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              <div className="flex justify-between gap-2"><span className="text-slate-500 dark:text-slate-400">Status</span><strong className="capitalize">{selectedAmbulance.status}</strong></div>
              <div className="flex justify-between gap-2"><span className="text-slate-500 dark:text-slate-400">Current position</span><strong className="font-mono">{selectedAmbulance.lat.toFixed(4)}, {selectedAmbulance.lng.toFixed(4)}</strong></div>
              <div className="flex justify-between gap-2"><span className="text-slate-500 dark:text-slate-400">Destination</span><strong className="text-right">{hospitals.find((hospital) => hospital.id === selectedAmbulance.assigned_hospital_id)?.name ?? "Unassigned"}</strong></div>
              {selectedAmbulance.patient_condition && <p className="border-t border-slate-200 dark:border-slate-700 pt-2 text-slate-600 dark:text-slate-300">{selectedAmbulance.patient_condition}</p>}
              <button
                type="button"
                onClick={() => {
                  setTrackingAmbulanceId(selectedAmbulance.id);
                  setGpsPanelOpen(true);
                }}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Share this unit's GPS
              </button>
            </div>
          )}

          {selectedFacility && routeOrigin && (
            <div className="mt-3 border-t border-slate-200 dark:border-slate-700 pt-2 text-[11px] text-slate-600 dark:text-slate-300">
              {!activeRoute ? "Calculating route..." : `${activeRoute.result.distanceKm.toFixed(1)} km · ${Math.max(1, Math.round(activeRoute.result.durationMinutes))} min · ${activeRoute.result.isRoadRoute ? "OSRM route" : "straight-line estimate"}`}
            </div>
          )}
        </section>
      )}

      {locationStatus === "ready" && userLocation && !selectedFacility && !selectedAmbulance && (
        <div className="absolute bottom-3 right-3 z-10 rounded-md bg-white/90 dark:bg-slate-900/90 px-2.5 py-1.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 shadow">
          GPS location active
        </div>
      )}
    </div>
  );
}
