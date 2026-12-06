import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { motion } from 'framer-motion';
import { Bike, CheckCircle2, Clock, MapPin, Navigation, Play, X } from 'lucide-react';
import type { Order } from '../types';

interface OrderTrackerModalProps {
  order: Order;
  onClose: () => void;
  onAdvance: (orderId: number) => void;
  onAutoDispatch: (orderId: number) => void;
  advancing: boolean;
}

const STEPS = [
  { key: 'placed', label: 'Order Placed' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'picked_up', label: 'Picked Up' },
  { key: 'arriving', label: 'Arriving' },
  { key: 'delivered', label: 'Delivered' },
] as const;

export function OrderTrackerModal({ order, onClose, onAdvance, onAutoDispatch, advancing }: OrderTrackerModalProps) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const leafletRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!mapRef.current || leafletRef.current) return;
    const map = L.map(mapRef.current, {
      center: [order.courier_lat, order.courier_lng],
      zoom: 13,
      zoomControl: false,
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    leafletRef.current = map;

    return () => {
      map.remove();
      leafletRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = leafletRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    const points: [number, number][] = [[order.delivery_lat, order.delivery_lng]];

    if (order.restaurant) {
      points.push([order.restaurant.lat, order.restaurant.lng]);
      L.marker([order.restaurant.lat, order.restaurant.lng], {
        icon: L.divIcon({
          className: '',
          html: `<div style="background:#111;color:#fff;padding:4px 8px;border-radius:999px;font-size:11px;font-weight:800;white-space:nowrap;transform:translate(-50%,-50%);border:2px solid #fff;">🍽️ ${order.restaurant.name}</div>`,
          iconSize: [0, 0],
        }),
      }).addTo(layer);
    }

    L.marker([order.delivery_lat, order.delivery_lng], {
      icon: L.divIcon({
        className: '',
        html: `<div style="background:#EA580C;color:#fff;padding:4px 8px;border-radius:999px;font-size:11px;font-weight:800;white-space:nowrap;transform:translate(-50%,-50%);border:2px solid #fff;">🏠 You</div>`,
        iconSize: [0, 0],
      }),
    }).addTo(layer);

    L.marker([order.courier_lat, order.courier_lng], {
      icon: L.divIcon({
        className: '',
        html: `<div style="background:#fff;color:#111;padding:5px 9px;border-radius:999px;font-size:12px;font-weight:900;white-space:nowrap;transform:translate(-50%,-50%);border:3px solid #EA580C;box-shadow:0 4px 12px rgba(0,0,0,0.3);">🛵 ${order.courier_name}</div>`,
        iconSize: [0, 0],
      }),
    }).addTo(layer);

    let streetRoute: [number, number][] = [];
    try {
      streetRoute = JSON.parse(order.route_json || '[]');
    } catch {
      streetRoute = [];
    }

    if (streetRoute.length >= 2) {
      L.polyline(streetRoute, { color: '#EA580C', weight: 4, opacity: 0.85 }).addTo(layer);
    } else if (order.restaurant) {
      L.polyline(
        [
          [order.restaurant.lat, order.restaurant.lng],
          [order.courier_lat, order.courier_lng],
          [order.delivery_lat, order.delivery_lng],
        ],
        { color: '#EA580C', weight: 4, dashArray: '6 6' }
      ).addTo(layer);
    }

    map.fitBounds(L.latLngBounds(streetRoute.length >= 2 ? streetRoute : points), { padding: [45, 45] });
  }, [order]);

  const currentIdx = STEPS.findIndex((s) => s.key === order.status);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <motion.div
        initial={{ y: 50, opacity: 0, scale: 0.97 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 50, opacity: 0, scale: 0.97 }}
        transition={{ type: 'spring', damping: 26, stiffness: 300 }}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
          <div>
            <div className="text-xs font-bold text-[#EA580C] uppercase">Order #{order.id}</div>
            <h2 className="text-lg font-extrabold text-zinc-900">
              {order.status === 'delivered'
                ? 'Delivered! Enjoy your meal'
                : `${STEPS[Math.max(0, currentIdx)]?.label} • ${order.restaurant?.name || ''}`}
            </h2>
          </div>
          <button onClick={onClose} className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div ref={mapRef} className="h-64 w-full shrink-0 bg-zinc-100" />

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Progress Stepper */}
          <div className="grid grid-cols-5 gap-1">
            {STEPS.map((s, idx) => {
              const active = idx <= currentIdx;
              return (
                <div key={s.key} className="text-center">
                  <div className={`h-1.5 rounded-full ${active ? 'bg-[#EA580C]' : 'bg-zinc-200'}`} />
                  <div className={`mt-1.5 text-[10px] font-bold ${active ? 'text-zinc-900' : 'text-zinc-400'}`}>
                    {s.label}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-zinc-100 bg-zinc-50 p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#EA580C]/15 text-[#EA580C]">
                {order.status === 'delivered' ? <CheckCircle2 className="h-6 w-6" /> : <Bike className="h-6 w-6" />}
              </div>
              <div>
                <div className="text-sm font-bold text-zinc-900">Courier: {order.courier_name}</div>
                <div className="flex items-center gap-1 text-xs text-zinc-500">
                  <MapPin className="h-3.5 w-3.5" />
                  {order.delivery_address}
                </div>
              </div>
            </div>
            {order.status !== 'delivered' && (
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => onAutoDispatch(order.id)}
                  className="flex items-center gap-1.5 rounded-full bg-[#EA580C] px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#05a858]"
                >
                  <Play className="h-3.5 w-3.5" />
                  Live Auto-Ride
                </button>
                <button
                  onClick={() => onAdvance(order.id)}
                  disabled={advancing}
                  className="flex items-center gap-1.5 rounded-full bg-black px-3.5 py-2 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  Next Step
                </button>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-zinc-100 p-4">
            <div className="mb-2 flex items-center justify-between text-xs font-bold text-zinc-500 uppercase">
              <span>Order Summary</span>
              <span className="flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                Est. {order.restaurant?.delivery_time_min ?? 25} min
              </span>
            </div>
            <div className="space-y-1.5 text-sm">
              {order.items.map((it) => (
                <div key={it.id} className="flex justify-between">
                  <span className="text-zinc-800">
                    {it.quantity}× {it.name}
                  </span>
                  <span className="font-semibold">€{it.line_total.toFixed(2)}</span>
                </div>
              ))}
              <div className="flex justify-between border-t border-zinc-100 pt-2 font-extrabold text-zinc-900">
                <span>Total Paid</span>
                <span>€{order.total.toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
