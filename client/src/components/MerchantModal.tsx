import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Store, X } from 'lucide-react';
import { api } from '../api';
import type { MenuItem, Order } from '../types';

interface MerchantModalProps {
  onClose: () => void;
}

export function MerchantModal({ onClose }: MerchantModalProps) {
  const [tab, setTab] = useState<'orders' | 'menu'>('orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [menuItems, setMenuItems] = useState<(MenuItem & { restaurant_name: string })[]>([]);

  async function load() {
    const res = await api.getMerchantOverview();
    setOrders(res.orders);
    setMenuItems(res.menuItems);
  }

  useEffect(() => {
    load().catch(() => {});
  }, []);

  async function handleAdvance(orderId: number) {
    const res = await api.advanceOrder(orderId);
    setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
  }

  async function handleToggleItem(itemId: number) {
    const res = await api.toggleMenuItem(itemId);
    setMenuItems((prev) =>
      prev.map((m) => (m.id === itemId ? { ...m, is_available: res.is_available ? 1 : 0 } : m))
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-100 px-6 py-4">
          <div className="flex items-center gap-2">
            <Store className="h-5 w-5 text-orange-600" />
            <h2 className="text-lg font-extrabold text-zinc-900">KiezEats Partner Dashboard</h2>
          </div>
          <button onClick={onClose} className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex gap-2 border-b border-zinc-100 bg-zinc-50 px-6 py-2.5">
          <button
            onClick={() => setTab('orders')}
            className={`rounded-full px-4 py-1.5 text-xs font-bold ${
              tab === 'orders' ? 'bg-black text-white' : 'text-zinc-600'
            }`}
          >
            Incoming Orders ({orders.length})
          </button>
          <button
            onClick={() => setTab('menu')}
            className={`rounded-full px-4 py-1.5 text-xs font-bold ${
              tab === 'menu' ? 'bg-black text-white' : 'text-zinc-600'
            }`}
          >
            Menu Availability ({menuItems.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'orders' && (
            <div className="space-y-3">
              {orders.length === 0 ? (
                <div className="rounded-xl bg-zinc-50 p-8 text-center text-sm text-zinc-500">
                  No orders yet. Place an order as a customer to manage it here!
                </div>
              ) : (
                orders.map((o) => (
                  <div
                    key={o.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 p-4"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-zinc-900">Order #{o.id}</span>
                        <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-zinc-700">
                          {o.status}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-500">
                        {o.restaurant?.name} • {o.items.length} items • €{o.total.toFixed(2)}
                      </div>
                    </div>
                    {o.status !== 'delivered' ? (
                      <button
                        onClick={() => handleAdvance(o.id)}
                        className="flex items-center gap-1 rounded-full bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700"
                      >
                        Advance Status
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <span className="flex items-center gap-1 text-xs font-bold text-orange-600">
                        <CheckCircle2 className="h-4 w-4" />
                        Completed
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'menu' && (
            <div className="space-y-2">
              {menuItems.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-xl border border-zinc-200 px-4 py-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-zinc-900">
                      {m.name} <span className="text-zinc-400">({m.restaurant_name})</span>
                    </div>
                    <div className="text-zinc-500">€{m.price.toFixed(2)}</div>
                  </div>
                  <button
                    onClick={() => handleToggleItem(m.id)}
                    className={`rounded-full px-3 py-1.5 font-bold ${
                      m.is_available ? 'bg-orange-50 text-orange-600' : 'bg-red-50 text-red-600'
                    }`}
                  >
                    {m.is_available ? 'In Stock' : 'Sold Out'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
