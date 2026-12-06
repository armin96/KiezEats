import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Plus, Store, X } from 'lucide-react';
import { api } from '../api';
import type { MenuItem, Order, Restaurant } from '../types';

interface MerchantModalProps {
  onClose: () => void;
  onCatalogChanged: () => void;
}

export function MerchantModal({ onClose, onCatalogChanged }: MerchantModalProps) {
  const [tab, setTab] = useState<'orders' | 'restaurants' | 'menu'>('orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [menuItems, setMenuItems] = useState<(MenuItem & { restaurant_name: string })[]>([]);
  const [stats, setStats] = useState({ total_orders: 0, gross_revenue: 0, active_orders: 0 });

  // Add Restaurant form
  const [restName, setRestName] = useState('');
  const [restCuisine, setRestCuisine] = useState('Burgers • Grill');
  const [restCategory, setRestCategory] = useState('Burgers');
  const [restAddress, setRestAddress] = useState('Friedrichstraße 88, Berlin');

  // Add Dish form
  const [dishRestId, setDishRestId] = useState<number>(1);
  const [dishName, setDishName] = useState('');
  const [dishPrice, setDishPrice] = useState('12.50');
  const [dishSection, setDishSection] = useState('Popular');

  async function load() {
    const res = await api.getMerchantOverview();
    setOrders(res.orders);
    setRestaurants(res.restaurants);
    setMenuItems(res.menuItems);
    setStats(res.stats);
    if (res.restaurants.length > 0 && dishRestId === 1) {
      setDishRestId(res.restaurants[0].id);
    }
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

  async function handleToggleRestaurant(restId: number) {
    const res = await api.toggleRestaurant(restId);
    setRestaurants((prev) => prev.map((r) => (r.id === restId ? { ...r, is_open: res.is_open ? 1 : 0 } : r)));
    onCatalogChanged();
  }

  async function handleAddRestaurant(e: React.FormEvent) {
    e.preventDefault();
    if (!restName.trim()) return;
    const res = await api.createRestaurant({
      name: restName,
      cuisine: restCuisine,
      category: restCategory,
      delivery_time_min: 22,
      delivery_fee: 1.49,
      address: restAddress,
    });
    setRestaurants((prev) => [...prev, res.restaurant]);
    setRestName('');
    onCatalogChanged();
  }

  async function handleAddDish(e: React.FormEvent) {
    e.preventDefault();
    if (!dishName.trim()) return;
    const res = await api.createMenuItem({
      restaurantId: dishRestId,
      section: dishSection,
      name: dishName,
      description: 'Freshly prepared kitchen special',
      price: Number(dishPrice) || 10,
    });
    setMenuItems((prev) => [res.item, ...prev]);
    setDishName('');
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <Store className="h-5 w-5 text-orange-600" />
            <h2 className="text-lg font-extrabold text-stone-900">KiezEats Partner & Restaurant Admin</h2>
          </div>
          <button onClick={onClose} className="rounded-full p-1.5 text-stone-500 hover:bg-stone-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* KPI Bar */}
        <div className="grid grid-cols-3 gap-3 border-b border-stone-100 bg-[#FAF8F5] px-6 py-3">
          <div className="rounded-xl border border-stone-200 bg-white p-3">
            <div className="text-[11px] font-semibold text-stone-500 uppercase">Total Orders</div>
            <div className="text-xl font-black text-stone-900">{stats.total_orders}</div>
          </div>
          <div className="rounded-xl border border-stone-200 bg-white p-3">
            <div className="text-[11px] font-semibold text-stone-500 uppercase">Active Kitchen/Delivery</div>
            <div className="text-xl font-black text-orange-600">{stats.active_orders || 0}</div>
          </div>
          <div className="rounded-xl border border-stone-200 bg-white p-3">
            <div className="text-[11px] font-semibold text-stone-500 uppercase">Gross Revenue</div>
            <div className="text-xl font-black text-stone-900">€{Number(stats.gross_revenue || 0).toFixed(2)}</div>
          </div>
        </div>

        <div className="flex gap-2 border-b border-stone-100 bg-stone-50 px-6 py-2.5">
          <button
            onClick={() => setTab('orders')}
            className={`rounded-full px-4 py-1.5 text-xs font-bold ${
              tab === 'orders' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-200/60'
            }`}
          >
            Orders ({orders.length})
          </button>
          <button
            onClick={() => setTab('restaurants')}
            className={`rounded-full px-4 py-1.5 text-xs font-bold ${
              tab === 'restaurants' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-200/60'
            }`}
          >
            Restaurants ({restaurants.length})
          </button>
          <button
            onClick={() => setTab('menu')}
            className={`rounded-full px-4 py-1.5 text-xs font-bold ${
              tab === 'menu' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-200/60'
            }`}
          >
            Menu Items ({menuItems.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'orders' && (
            <div className="space-y-3">
              {orders.length === 0 ? (
                <div className="rounded-xl bg-stone-50 p-8 text-center text-sm text-stone-500">
                  No orders yet. Place an order as a customer to manage it here!
                </div>
              ) : (
                orders.map((o) => (
                  <div
                    key={o.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-4"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-stone-900">Order #{o.id}</span>
                        <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-stone-700">
                          {o.status.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="text-xs text-stone-500">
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
                      <span className="flex items-center gap-1 text-xs font-bold text-emerald-600">
                        <CheckCircle2 className="h-4 w-4" />
                        Delivered
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'restaurants' && (
            <div className="space-y-5">
              <form
                onSubmit={handleAddRestaurant}
                className="grid grid-cols-1 gap-2 rounded-xl border border-stone-200 bg-stone-50 p-4 sm:grid-cols-5"
              >
                <input
                  type="text"
                  required
                  placeholder="Restaurant name"
                  value={restName}
                  onChange={(e) => setRestName(e.target.value)}
                  className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs outline-none sm:col-span-2"
                />
                <input
                  type="text"
                  placeholder="Cuisine tags"
                  value={restCuisine}
                  onChange={(e) => setRestCuisine(e.target.value)}
                  className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs outline-none"
                />
                <select
                  value={restCategory}
                  onChange={(e) => setRestCategory(e.target.value)}
                  className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs outline-none"
                >
                  {['Burgers', 'Pizza', 'Sushi', 'Healthy', 'Asian', 'Mexican', 'Desserts'].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="flex items-center justify-center gap-1 rounded-lg bg-stone-900 px-3 py-2 text-xs font-bold text-white hover:bg-stone-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Store
                </button>
              </form>

              <div className="space-y-2">
                {restaurants.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-xl border border-stone-200 px-4 py-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-stone-900">
                        {r.name} <span className="text-stone-400">({r.category})</span>
                      </div>
                      <div className="text-stone-500">
                        {r.address} • ⭐ {r.rating.toFixed(1)} • €{r.delivery_fee.toFixed(2)} fee
                      </div>
                    </div>
                    <button
                      onClick={() => handleToggleRestaurant(r.id)}
                      className={`rounded-full px-3.5 py-1.5 font-bold ${
                        r.is_open ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'
                      }`}
                    >
                      {r.is_open ? 'Open' : 'Closed'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'menu' && (
            <div className="space-y-5">
              <form
                onSubmit={handleAddDish}
                className="grid grid-cols-1 gap-2 rounded-xl border border-stone-200 bg-stone-50 p-4 sm:grid-cols-5"
              >
                <select
                  value={dishRestId}
                  onChange={(e) => setDishRestId(Number(e.target.value))}
                  className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs outline-none"
                >
                  {restaurants.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  placeholder="Dish name"
                  value={dishName}
                  onChange={(e) => setDishName(e.target.value)}
                  className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs outline-none sm:col-span-2"
                />
                <input
                  type="number"
                  step="0.1"
                  required
                  placeholder="Price €"
                  value={dishPrice}
                  onChange={(e) => setDishPrice(e.target.value)}
                  className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs outline-none"
                />
                <button
                  type="submit"
                  className="flex items-center justify-center gap-1 rounded-lg bg-orange-600 px-3 py-2 text-xs font-bold text-white hover:bg-orange-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Dish
                </button>
              </form>

              <div className="space-y-2">
                {menuItems.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-xl border border-stone-200 px-4 py-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-stone-900">
                        {m.name} <span className="text-stone-400">({m.restaurant_name})</span>
                      </div>
                      <div className="text-stone-500">€{m.price.toFixed(2)}</div>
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
