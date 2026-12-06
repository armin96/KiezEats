import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChefHat,
  Plus,
  Save,
  Store,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { api } from '../api';
import type { MenuItem, Order, Restaurant } from '../types';

interface PartnerDashboardProps {
  onBackToStorefront: () => void;
  onCatalogChanged: () => void;
}

export function PartnerDashboard({ onBackToStorefront, onCatalogChanged }: PartnerDashboardProps) {
  const [section, setSection] = useState<'overview' | 'kanban' | 'menu' | 'restaurants'>('kanban');
  const [orders, setOrders] = useState<Order[]>([]);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [menuItems, setMenuItems] = useState<(MenuItem & { restaurant_name: string })[]>([]);
  const [stats, setStats] = useState({ total_orders: 0, gross_revenue: 0, active_orders: 0 });
  const [selectedRestFilter, setSelectedRestFilter] = useState<number>(0);
  const [editingPrice, setEditingPrice] = useState<Record<number, string>>({});
  const [toast, setToast] = useState<string | null>(null);

  // Add Restaurant
  const [restName, setRestName] = useState('');
  const [restCuisine, setRestCuisine] = useState('Burgers • Grill');
  const [restCategory, setRestCategory] = useState('Burgers');
  const [restAddress, setRestAddress] = useState('Friedrichstraße 88, Berlin');

  // Add Dish
  const [dishRestId, setDishRestId] = useState<number>(1);
  const [dishName, setDishName] = useState('');
  const [dishPrice, setDishPrice] = useState('12.50');
  const [dishSection, setDishSection] = useState('Popular');

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }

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
    notify(`Order #${orderId} moved to ${res.order.status.replace('_', ' ')}`);
  }

  async function handleToggleRestaurant(restId: number) {
    const res = await api.toggleRestaurant(restId);
    setRestaurants((prev) => prev.map((r) => (r.id === restId ? { ...r, is_open: res.is_open ? 1 : 0 } : r)));
    onCatalogChanged();
    notify(res.is_open ? 'Restaurant opened' : 'Restaurant closed');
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
    notify(`Added ${res.restaurant.name}`);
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
    notify(`Added ${res.item.name}`);
  }

  async function handleSavePrice(itemId: number) {
    const val = Number(editingPrice[itemId]);
    if (!val || val <= 0) return;
    const res = await api.updateMenuItem(itemId, { price: val });
    setMenuItems((prev) => prev.map((m) => (m.id === itemId ? res.item : m)));
    notify(`Updated price to €${val.toFixed(2)}`);
  }

  async function handleToggleItem(itemId: number) {
    const res = await api.toggleMenuItem(itemId);
    setMenuItems((prev) =>
      prev.map((m) => (m.id === itemId ? { ...m, is_available: res.is_available ? 1 : 0 } : m))
    );
  }

  async function handleDeleteItem(itemId: number) {
    await api.deleteMenuItem(itemId);
    setMenuItems((prev) => prev.filter((m) => m.id !== itemId));
    notify('Menu item removed');
  }

  const filteredMenu =
    selectedRestFilter === 0 ? menuItems : menuItems.filter((m) => m.restaurant_id === selectedRestFilter);

  const kanbanColumns = [
    { id: 'placed', title: 'New Orders', items: orders.filter((o) => o.status === 'placed'), color: 'border-amber-400' },
    { id: 'preparing', title: 'Preparing', items: orders.filter((o) => o.status === 'preparing'), color: 'border-orange-500' },
    {
      id: 'delivery',
      title: 'Out for Delivery',
      items: orders.filter((o) => o.status === 'picked_up' || o.status === 'arriving'),
      color: 'border-sky-500',
    },
    { id: 'delivered', title: 'Delivered', items: orders.filter((o) => o.status === 'delivered'), color: 'border-emerald-500' },
  ];

  // Revenue by restaurant for Overview chart
  const revenueByRest = restaurants
    .map((r) => {
      const rev = orders
        .filter((o) => o.restaurant_id === r.id)
        .reduce((s, o) => s + o.total, 0);
      return { name: r.name, rev };
    })
    .sort((a, b) => b.rev - a.rev)
    .slice(0, 6);
  const maxRev = Math.max(1, ...revenueByRest.map((r) => r.rev));

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF8F5] text-stone-900 lg:flex-row">
      {/* Sidebar */}
      <aside className="flex w-full shrink-0 flex-col justify-between border-b border-stone-200 bg-stone-950 p-5 text-white lg:w-64 lg:border-r lg:border-b-0">
        <div>
          <div className="mb-6 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-600 text-white">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-black tracking-tight">KiezEats</div>
              <div className="text-[11px] font-semibold text-orange-400">Partner Operations</div>
            </div>
          </div>

          <nav className="flex flex-row gap-1.5 overflow-x-auto lg:flex-col">
            {[
              { id: 'kanban', label: 'Kitchen Live Board', Icon: ChefHat },
              { id: 'overview', label: 'Analytics & Revenue', Icon: BarChart3 },
              { id: 'menu', label: 'Menu & Pricing', Icon: UtensilsCrossed },
              { id: 'restaurants', label: 'Restaurants', Icon: Store },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                onClick={() => setSection(id as typeof section)}
                className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-bold transition ${
                  section === id ? 'bg-orange-600 text-white' : 'text-stone-400 hover:bg-stone-900 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </div>

        <button
          onClick={onBackToStorefront}
          className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-stone-800 bg-stone-900 px-4 py-2.5 text-xs font-bold text-stone-200 transition hover:bg-stone-800 lg:mt-0"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Storefront
        </button>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 p-5 sm:p-8">
        {toast && (
          <div className="fixed top-5 right-5 z-50 rounded-xl bg-stone-900 px-4 py-2.5 text-xs font-bold text-white shadow-xl">
            {toast}
          </div>
        )}

        {/* Top KPI Row */}
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <div className="text-xs font-semibold text-stone-500">Total Orders</div>
            <div className="mt-1 text-2xl font-black text-stone-900">{stats.total_orders}</div>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <div className="text-xs font-semibold text-stone-500">Active Kitchen / Courier</div>
            <div className="mt-1 text-2xl font-black text-orange-600">{stats.active_orders || 0}</div>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <div className="text-xs font-semibold text-stone-500">Gross Revenue</div>
            <div className="mt-1 text-2xl font-black text-stone-900">€{Number(stats.gross_revenue || 0).toFixed(2)}</div>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <div className="text-xs font-semibold text-stone-500">Open Stores</div>
            <div className="mt-1 text-2xl font-black text-emerald-600">
              {restaurants.filter((r) => r.is_open).length} / {restaurants.length}
            </div>
          </div>
        </div>

        {/* Section: Kitchen Live Board (Kanban) */}
        {section === 'kanban' && (
          <div>
            <div className="mb-4 flex items-center justify-between">
              <h1 className="text-xl font-black text-stone-900">Kitchen Live Board</h1>
              <button
                onClick={() => load()}
                className="rounded-xl border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50"
              >
                Refresh Orders
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              {kanbanColumns.map((col) => (
                <div key={col.id} className={`flex flex-col rounded-2xl border-t-4 ${col.color} bg-white p-4 shadow-xs`}>
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-stone-900">{col.title}</h3>
                    <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs font-bold text-stone-700">
                      {col.items.length}
                    </span>
                  </div>
                  <div className="space-y-3">
                    {col.items.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-stone-200 p-4 text-center text-xs text-stone-400">
                        No orders
                      </div>
                    ) : (
                      col.items.map((o) => (
                        <div key={o.id} className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-3.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black text-stone-900">#{o.id} • {o.restaurant?.name}</span>
                            <span className="text-xs font-bold text-orange-600">€{o.total.toFixed(2)}</span>
                          </div>
                          <div className="mt-1.5 space-y-0.5 text-xs text-stone-600">
                            {o.items.map((it) => (
                              <div key={it.id}>
                                {it.quantity}× {it.name}
                              </div>
                            ))}
                          </div>
                          <div className="mt-2 truncate text-[11px] text-stone-500">📍 {o.delivery_address}</div>
                          {o.notes && <div className="mt-1 text-[11px] font-medium text-amber-700">Note: {o.notes}</div>}
                          {o.status !== 'delivered' ? (
                            <button
                              onClick={() => handleAdvance(o.id)}
                              className="mt-3 flex w-full items-center justify-center gap-1 rounded-lg bg-stone-900 py-2 text-xs font-bold text-white hover:bg-orange-600"
                            >
                              {o.status === 'placed'
                                ? 'Accept & Prepare'
                                : o.status === 'preparing'
                                  ? 'Hand to Courier'
                                  : o.status === 'picked_up'
                                    ? 'Mark Arriving'
                                    : 'Mark Delivered'}
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <div className="mt-2 flex items-center gap-1 text-[11px] font-bold text-emerald-600">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Completed
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Section: Analytics & Revenue */}
        {section === 'overview' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-stone-200 bg-white p-6">
              <h2 className="mb-4 text-base font-extrabold text-stone-900">Revenue by Restaurant</h2>
              <div className="space-y-4">
                {revenueByRest.map((r) => (
                  <div key={r.name}>
                    <div className="mb-1 flex justify-between text-xs font-bold">
                      <span>{r.name}</span>
                      <span>€{r.rev.toFixed(2)}</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
                      <div
                        className="h-full rounded-full bg-orange-600"
                        style={{ width: `${Math.max(4, (r.rev / maxRev) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-6">
              <h2 className="mb-4 text-base font-extrabold text-stone-900">Recent Order Activity</h2>
              <div className="space-y-2.5">
                {orders.slice(0, 6).map((o) => (
                  <div
                    key={o.id}
                    className="flex items-center justify-between rounded-xl border border-stone-100 bg-[#FAF8F5] px-4 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-bold text-stone-900">#{o.id} {o.restaurant?.name}</span>
                      <div className="text-stone-500">{o.delivery_address}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-stone-900">€{o.total.toFixed(2)}</div>
                      <div className="uppercase text-orange-600">{o.status.replace('_', ' ')}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Section: Menu & Pricing */}
        {section === 'menu' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-xl font-black text-stone-900">Menu & Pricing Manager</h1>
              <select
                value={selectedRestFilter}
                onChange={(e) => setSelectedRestFilter(Number(e.target.value))}
                className="rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold outline-none"
              >
                <option value={0}>All Restaurants ({menuItems.length} items)</option>
                {restaurants.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            <form
              onSubmit={handleAddDish}
              className="grid grid-cols-1 gap-2 rounded-2xl border border-stone-200 bg-white p-4 sm:grid-cols-6"
            >
              <select
                value={dishRestId}
                onChange={(e) => setDishRestId(Number(e.target.value))}
                className="rounded-xl border border-stone-200 px-3 py-2 text-xs outline-none sm:col-span-2"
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
                placeholder="New dish name"
                value={dishName}
                onChange={(e) => setDishName(e.target.value)}
                className="rounded-xl border border-stone-200 px-3 py-2 text-xs outline-none sm:col-span-2"
              />
              <input
                type="number"
                step="0.1"
                required
                placeholder="Price €"
                value={dishPrice}
                onChange={(e) => setDishPrice(e.target.value)}
                className="rounded-xl border border-stone-200 px-3 py-2 text-xs outline-none"
              />
              <button
                type="submit"
                className="flex items-center justify-center gap-1 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700"
              >
                <Plus className="h-4 w-4" />
                Add Dish
              </button>
            </form>

            <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
              <div className="divide-y divide-stone-100">
                {filteredMenu.map((m) => (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                    <div className="min-w-[200px] flex-1">
                      <div className="font-bold text-stone-900">{m.name}</div>
                      <div className="text-stone-500">
                        {m.restaurant_name} • {m.section}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1 rounded-lg border border-stone-200 px-2 py-1">
                        <span>€</span>
                        <input
                          type="number"
                          step="0.1"
                          value={editingPrice[m.id] ?? m.price.toFixed(2)}
                          onChange={(e) => setEditingPrice((prev) => ({ ...prev, [m.id]: e.target.value }))}
                          className="w-14 bg-transparent font-bold outline-none"
                        />
                        <button
                          onClick={() => handleSavePrice(m.id)}
                          title="Save price"
                          className="rounded p-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
                        >
                          <Save className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <button
                        onClick={() => handleToggleItem(m.id)}
                        className={`rounded-full px-3 py-1.5 font-bold ${
                          m.is_available ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'
                        }`}
                      >
                        {m.is_available ? 'In Stock' : 'Sold Out'}
                      </button>

                      <button
                        onClick={() => handleDeleteItem(m.id)}
                        title="Delete item"
                        className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Section: Restaurants */}
        {section === 'restaurants' && (
          <div className="space-y-5">
            <h1 className="text-xl font-black text-stone-900">Restaurants Directory</h1>
            <form
              onSubmit={handleAddRestaurant}
              className="grid grid-cols-1 gap-2 rounded-2xl border border-stone-200 bg-white p-4 sm:grid-cols-5"
            >
              <input
                type="text"
                required
                placeholder="Restaurant name"
                value={restName}
                onChange={(e) => setRestName(e.target.value)}
                className="rounded-xl border border-stone-200 px-3 py-2 text-xs outline-none sm:col-span-2"
              />
              <input
                type="text"
                placeholder="Cuisine tags"
                value={restCuisine}
                onChange={(e) => setRestCuisine(e.target.value)}
                className="rounded-xl border border-stone-200 px-3 py-2 text-xs outline-none"
              />
              <select
                value={restCategory}
                onChange={(e) => setRestCategory(e.target.value)}
                className="rounded-xl border border-stone-200 px-3 py-2 text-xs outline-none"
              >
                {['Burgers', 'Pizza', 'Sushi', 'Healthy', 'Asian', 'Mexican', 'Desserts'].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="flex items-center justify-center gap-1 rounded-xl bg-stone-900 px-4 py-2 text-xs font-bold text-white hover:bg-stone-800"
              >
                <Plus className="h-4 w-4" />
                Add Store
              </button>
            </form>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {restaurants.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-2xl border border-stone-200 bg-white p-4"
                >
                  <div>
                    <div className="font-bold text-stone-900">
                      {r.name} <span className="text-xs text-stone-400">({r.category})</span>
                    </div>
                    <div className="mt-0.5 text-xs text-stone-500">
                      {r.address} • ⭐ {r.rating.toFixed(1)} • €{r.delivery_fee.toFixed(2)} fee
                    </div>
                  </div>
                  <button
                    onClick={() => handleToggleRestaurant(r.id)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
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
      </div>
    </div>
  );
}
