import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { Restaurant } from '../types';

interface RestaurantsMapProps {
  restaurants: Restaurant[];
  onSelect: (restaurant: Restaurant) => void;
}

export function RestaurantsMap({ restaurants, onSelect }: RestaurantsMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [52.52, 13.405],
      zoom: 12,
      zoomControl: false,
    });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    if (restaurants.length === 0) return;

    const bounds: [number, number][] = [];
    for (const r of restaurants) {
      bounds.push([r.lat, r.lng]);
      const marker = L.marker([r.lat, r.lng], {
        icon: L.divIcon({
          className: '',
          html: `
            <div style="
              background: #1c1917;
              color: #ffffff;
              border: 2px solid #ea580c;
              border-radius: 9999px;
              padding: 5px 10px;
              font-size: 11px;
              font-weight: 800;
              white-space: nowrap;
              box-shadow: 0 6px 16px rgba(0,0,0,0.3);
              cursor: pointer;
              transform: translate(-50%, -50%);
            ">
              ⭐ ${r.rating.toFixed(1)} · ${r.name.split(' ')[0]}
            </div>
          `,
          iconSize: [0, 0],
        }),
      });
      marker.on('click', () => onSelect(r));
      marker.addTo(layer);
    }
    map.fitBounds(L.latLngBounds(bounds), { padding: [40, 40] });
  }, [restaurants, onSelect]);

  return <div ref={containerRef} className="h-[520px] w-full rounded-3xl border border-zinc-200 shadow-sm" />;
}
