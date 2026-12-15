import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface ZevMapController {
  setStations: (stations: any[], selectedId: string | null, onSelect: (st: any) => void) => void;
  setZones: (zones: any[], visible: boolean) => void;
  focusStation: (lat: number, lng: number) => void;
  destroy: () => void;
}

export function createZevLeafletMap(container: HTMLElement): ZevMapController {
  const map = L.map(container, {
    center: [35.52, 139.58],
    zoom: 10,
    zoomControl: true,
  });

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors | ZEVMAP',
    maxZoom: 19,
  }).addTo(map);

  const markerLayer = L.layerGroup().addTo(map);
  const zoneLayer = L.layerGroup().addTo(map);

  setTimeout(() => {
    map.invalidateSize();
  }, 150);

  return {
    setStations(stations, selectedId, onSelect) {
      markerLayer.clearLayers();
      for (const st of stations) {
        const est = st.vehicleEstimate;
        const displayKw = est ? (est.compatibleFlag ? `${est.expectedPeakKw}kW` : 'ERR') : `${st.maxOutputKwCached}kW`;
        const isSelected = st.id === selectedId;
        const bgColor = est && !est.compatibleFlag
          ? '#e11d48'
          : st.supports1000vCached
            ? '#059669'
            : st.supportsNacsCached
              ? '#2563eb'
              : st.maxOutputKwCached >= 90
                ? '#0d9488'
                : '#64748b';

        const icon = L.divIcon({
          className: 'zev-pin-wrapper',
          html: `<div style="background:${bgColor};color:#fff;padding:3px 8px;border-radius:9999px;font-weight:800;font-size:11px;white-space:nowrap;border:2px solid ${isSelected ? '#fde047' : '#ffffff'};box-shadow:0 3px 8px rgba(0,0,0,0.28);transform:translate(-50%,-50%);">${displayKw}</div>`,
          iconSize: [0, 0],
        });

        const marker = L.marker([st.lat, st.lng], { icon });
        marker.on('click', () => onSelect(st));
        const label = (window as any).pickText ? (window as any).pickText(st.nameJa, st.nameKo, st.nameEn) : st.nameJa;
        marker.bindTooltip(`${label} (${displayKw})`, { direction: 'top', offset: [0, -10] });
        marker.addTo(markerLayer);
      }
    },

    setZones(zones, visible) {
      zoneLayer.clearLayers();
      if (!visible) return;
      for (const z of zones) {
        if (!Array.isArray(z.coordinates) || z.coordinates.length < 3) continue;
        const poly = L.polygon(z.coordinates, {
          color: z.color || '#059669',
          weight: 2,
          fillOpacity: 0.12,
        });
        const zLabel = (window as any).pickText ? (window as any).pickText(z.nameJa, z.nameKo, z.nameEn) : z.nameJa;
        poly.bindTooltip(
          `${zLabel} · ${z.stationCount}拠点 / 急速${z.totalFastPorts}口`,
          { sticky: true },
        );
        poly.addTo(zoneLayer);
      }
    },

    focusStation(lat, lng) {
      map.flyTo([lat, lng], Math.max(map.getZoom(), 12), { duration: 0.5 });
    },

    destroy() {
      map.remove();
    },
  };
}
