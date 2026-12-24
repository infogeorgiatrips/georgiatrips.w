"use client";

/**
 * Mini map for the transfer calculator: the pickup (A) and drop-off (B)
 * points and the road between them. Dragging a pin, or clicking the map while
 * a field is still empty, sets that point exactly — for places the search
 * does not know. Loaded with next/dynamic (ssr: false): MapLibre needs window.
 *
 * Tiles: OpenFreeMap (free, no key, commercial use allowed) with its light
 * "positron" style, recoloured below and labelled in the page's language.
 * The OpenStreetMap credit is required by its licence, so it stays, folded
 * into a small (i) button.
 */

import React, { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./TransferMap.css";

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
const GEORGIA_CENTER = [43.4, 42.1]; // [lng, lat]
// The map cannot be panned far from Georgia, and a pin dropped outside the
// country is ignored, so a stray drag never prices a trip to Canada.
const GEORGIA = { west: 39.8, south: 40.8, east: 46.9, north: 43.8 };
const PAN_LIMIT = [[38.6, 40.2], [48.1, 44.4]];
// A wide map with a panel on it needs room to push the route aside.
const PAN_LIMIT_WIDE = [[32, 38], [54, 46.5]];
const inGeorgia = ({ lng, lat }) => lng >= GEORGIA.west && lng <= GEORGIA.east && lat >= GEORGIA.south && lat <= GEORGIA.north;

const START_COLOR = "#0c7186"; // --gt-teal-700, like the "From" field dot
const END_COLOR = "#ffae14"; // --gt-gold, like the "To" field dot
const ROUTE_COLOR = "#1767ae"; // --gt-primary

// Softer, warmer take on positron: tinted water and greenery.
const PAINT = {
  background: { "background-color": "#f6f5f1" },
  park: { "fill-color": "#e4ecdf" },
  landcover_wood: { "fill-color": "#dde8d7" },
  water: { "fill-color": "#cfe2ea" },
  waterway: { "line-color": "#bcd6e1" },
};
// Clutter a transfer map does not need.
const HIDDEN = ["label_state", "label_other", "highway-shield-non-us", "highway-shield-us-interstate", "road_shield_us", "highway-name-path", "highway-name-minor"];

// Arabic labels would need the RTL text plugin; Latin names read fine there.
const labelExpr = (lang) => {
  const own = lang && lang !== "ar" ? [["get", `name:${lang}`]] : [];
  return ["coalesce", ...own, ["get", "name:en"], ["get", "name:latin"], ["get", "name"]];
};

function styleMap(map, lang) {
  for (const [id, paint] of Object.entries(PAINT)) {
    if (!map.getLayer(id)) continue;
    for (const [prop, value] of Object.entries(paint)) map.setPaintProperty(id, prop, value);
  }
  for (const id of HIDDEN) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none");
  for (const layer of map.getStyle().layers) {
    if (layer.type === "symbol" && layer.layout?.["text-field"] && !HIDDEN.includes(layer.id) && !layer.id.includes("shield")) {
      map.setLayoutProperty(layer.id, "text-field", labelExpr(lang));
    }
  }
}

function pinElement(letter, color) {
  const el = document.createElement("div");
  el.className = "tf-map-pin";
  el.style.setProperty("--pin", color);
  // White letters are unreadable on the amber pin.
  if (color === END_COLOR) el.classList.add("tf-map-pin--end");
  el.innerHTML = `<span><b>${letter}</b></span>`;
  return el;
}

const EMPTY = { type: "FeatureCollection", features: [] };

// Free space around the route. A panel lying on the map (coverRef) takes its
// side of a wide map, or the bottom edge of a narrow one.
function viewPadding(map, cover) {
  const pad = { top: 40, bottom: 64, left: 40, right: 60 };
  if (!cover) return pad;
  const box = map.getContainer().getBoundingClientRect();
  const c = cover.getBoundingClientRect();
  if (c.width > box.width * 0.6) return { top: 84, bottom: Math.max(24, box.bottom - c.top + 16), left: 36, right: 52 };
  const onLeft = c.left + c.width / 2 < box.left + box.width / 2;
  const free = onLeft ? box.right - c.right : c.left - box.left;
  // On very wide screens the route keeps to the page's own width.
  const outer = Math.min(Math.max(70, (onLeft ? c.left - box.left : box.right - c.right) * 0.8), free / 3);
  const side = c.width + (onLeft ? c.left - box.left : box.right - c.right) + 48;
  return { top: 100, bottom: 110, left: onLeft ? side : outer, right: onLeft ? outer : side };
}

// clickMovesFrom: a click always moves pin A (the admin's single-point picker).
export default function TransferMap({ from, to, path, onPick, hint, lang = "ka", clickMovesFrom = false, coverRef = null }) {
  const elRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef({ from: null, to: null });
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [width, setWidth] = useState(0); // a new width needs a new view
  // Latest props for MapLibre's event handlers, which are bound once.
  const latest = useRef({ from, to, onPick, clickMovesFrom });
  latest.current = { from, to, onPick, clickMovesFrom };

  useEffect(() => {
    let map;
    try {
      map = new maplibregl.Map({
        container: elRef.current,
        style: STYLE_URL,
        center: GEORGIA_CENTER,
        zoom: 5.6,
        minZoom: 5.4,
        maxZoom: 17,
        maxBounds: coverRef ? PAN_LIMIT_WIDE : PAN_LIMIT,
        scrollZoom: false, // the page scrolls over the map
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        attributionControl: false,
      });
    } catch {
      setFailed(true); // no WebGL: the search fields still work on their own
      return undefined;
    }
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");

    map.on("style.load", () => {
      styleMap(map, lang);
      map.addSource("tf-route", { type: "geojson", data: EMPTY });
      map.addLayer({
        id: "tf-route-casing",
        type: "line",
        source: "tf-route",
        filter: ["==", ["get", "road"], true],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#ffffff", "line-width": 8, "line-opacity": 0.95 },
      });
      map.addLayer({
        id: "tf-route-line",
        type: "line",
        source: "tf-route",
        filter: ["==", ["get", "road"], true],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ROUTE_COLOR, "line-width": 4.5 },
      });
      map.addLayer({
        id: "tf-route-guess",
        type: "line",
        source: "tf-route",
        filter: ["==", ["get", "road"], false],
        layout: { "line-cap": "round" },
        paint: { "line-color": ROUTE_COLOR, "line-width": 2.5, "line-opacity": 0.55, "line-dasharray": [1.5, 2] },
      });
      setReady(true);
    });
    // The compact credit opens on load; start it folded into its (i) button.
    map.once("load", () => {
      elRef.current?.querySelector(".maplibregl-ctrl-attrib.maplibregl-compact-show")?.classList.remove("maplibregl-compact-show");
    });

    map.on("click", (e) => {
      if (!inGeorgia(e.lngLat)) return;
      const { from: a, to: b, onPick: pick, clickMovesFrom: moveA } = latest.current;
      if (!a || moveA) pick("from", e.lngLat.lat, e.lngLat.lng);
      else if (!b) pick("to", e.lngLat.lat, e.lngLat.lng);
    });
    map.on("resize", () => setWidth(map.getContainer().clientWidth));
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current = { from: null, to: null };
      setReady(false);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Labels follow the page language.
  useEffect(() => {
    if (ready && mapRef.current) styleMap(mapRef.current, lang);
  }, [lang, ready]);

  // Pins: moved in place when they exist, so a drag is not undone by a re-render.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = markersRef.current;
    for (const [key, point, letter, color] of [
      ["from", from, "A", START_COLOR],
      ["to", to, "B", END_COLOR],
    ]) {
      if (!point) {
        markers[key]?.remove();
        markers[key] = null;
      } else if (markers[key]) {
        markers[key].setLngLat([point.lng, point.lat]);
      } else {
        const marker = new maplibregl.Marker({ element: pinElement(letter, color), anchor: "bottom", draggable: true });
        marker.setLngLat([point.lng, point.lat]);
        marker.on("dragend", () => {
          const ll = marker.getLngLat();
          if (!inGeorgia(ll)) {
            // Back to where it was: outside Georgia is not a pickup point.
            const prev = latest.current[key];
            if (prev) marker.setLngLat([prev.lng, prev.lat]);
            return;
          }
          latest.current.onPick(key, ll.lat, ll.lng);
        });
        markers[key] = marker.addTo(map);
      }
    }
  }, [from?.lat, from?.lng, to?.lat, to?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  // Road line, or a dashed straight line until the road is known.
  useEffect(() => {
    const source = ready && mapRef.current?.getSource("tf-route");
    if (!source) return;
    if (!from || !to) {
      source.setData(EMPTY);
      return;
    }
    const road = path && path.length > 1;
    const coords = road ? path.map(([lat, lng]) => [lng, lat]) : [[from.lng, from.lat], [to.lng, to.lat]];
    source.setData({
      type: "Feature",
      properties: { road: Boolean(road) },
      geometry: { type: "LineString", coordinates: coords },
    });
  }, [ready, from?.lat, from?.lng, to?.lat, to?.lng, path]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep both points (and the road) in view.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const points = [from, to].filter(Boolean).map((p) => [p.lng, p.lat]);
    if (path?.length) points.push(...path.map(([lat, lng]) => [lng, lat]));
    if (!points.length) return;
    const padding = viewPadding(map, coverRef?.current);
    if (points.length === 1) {
      const offset = [(padding.left - padding.right) / 2, (padding.top - padding.bottom) / 2];
      map.easeTo({ center: points[0], zoom: 13, offset, duration: 600 });
      return;
    }
    const bounds = points.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds(points[0], points[0]));
    map.fitBounds(bounds, { padding, maxZoom: 15, duration: 700 });
  }, [from?.lat, from?.lng, to?.lat, to?.lng, path, width]); // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) return null;

  return (
    <div className="tf-map">
      <div ref={elRef} className="tf-map-canvas" />
      {hint && <p className="tf-map-hint">{hint}</p>}
    </div>
  );
}
