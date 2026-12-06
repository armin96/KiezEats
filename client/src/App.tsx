import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Beef,
  Clock,
  Croissant,
  Fish,
  Flame,
  Heart,
  Home,
  LayoutGrid,
  LogOut,
  Map as MapIcon,
  MapPin,
  MessageSquare,
  Pizza,
  Receipt,
  RotateCcw,
  Salad,
  Search,
  ShoppingBag,
  Soup,
  Sparkles,
  Star,
  Store,
  User as UserIcon,
  Utensils,
} from 'lucide-react';
import { api, getToken, setToken } from './api';
import type { CartItem, MenuItem, Order, Restaurant, Review, User } from './types';
import { AuthModal } from './components/AuthModal';
import { ItemModal } from './components/ItemModal';
import { CartDrawer } from './components/CartDrawer';
import { OrderTrackerModal } from './components/OrderTrackerModal';
import { PartnerDashboard } from './components/PartnerDashboard';
import { RestaurantsMap } from './components/RestaurantsMap';

const FALLBACK_FOOD_IMG =
  'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=800&q=80';

function handleImgError(e: React.SyntheticEvent<HTMLImageElement>) {
  if (e.currentTarget.src !== FALLBACK_FOOD_IMG) {
    e.currentTarget.src = FALLBACK_FOOD_IMG;
  }
}

const CATEGORIES = [
  { id: 'All', label: 'All', Icon: Utensils },
  { id: 'Burgers', label: 'Burgers', Icon: Beef },
  { id: 'Pizza', label: 'Pizza', Icon: Pizza },
  { id: 'Sushi', label: 'Sushi', Icon: Fish },
  { id: 'Healthy', label: 'Healthy', Icon: Salad },
  { id: 'Asian', label: 'Asian', Icon: Soup },
  { id: 'Mexican', label: 'Mexican', Icon: Flame },
  { id: 'Desserts', label: 'Bakery', Icon: Croissant },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);
  const [category, setCategory] = useState('All');
  const [sort, setSort] = useState('recommended');
  const [search, setSearch] = useState('');
  const [diningMode, setDiningMode] = useState<'delivery' | 'pickup'>('delivery');
  const [selectedAddress, setSelectedAddress] = useState('Hausotterplatz 4, 13409 Berlin');
  const [viewMode, setViewMode] = useState<'grid' | 'map'>('grid');
  const [onlyFast, setOnlyFast] = useState(false);
  const [onlyTopRated, setOnlyTopRated] = useState(false);
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  const [selectedRest, setSelectedRest] = useState<Restaurant | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [loadingRestaurants, setLoadingRestaurants] = useState(true);
  const [activeItem, setActiveItem] = useState<MenuItem | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [showCart, setShowCart] = useState(false);
  const [authModalRole, setAuthModalRole] = useState<'customer' | 'merchant' | null>(() =>
    window.location.pathname === '/partner' ? 'merchant' : null
  );
  const [showOrdersList, setShowOrdersList] = useState(false);
  const [showMerchant, setShowMerchant] = useState(() => window.location.pathname === '/partner');

  const [orders, setOrders] = useState<Order[]>([]);
  const [trackedOrder, setTrackedOrder] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }, []);

  const loadRestaurants = useCallback(async () => {
    setLoadingRestaurants(true);
    try {
      const res = await api.getRestaurants({ category, q: search, sort });
      setRestaurants(res.restaurants);
    } catch {
      // ignore
    } finally {
      setLoadingRestaurants(false);
    }
  }, [category, search, sort]);

  const loadSession = useCallback(async () => {
    if (!getToken()) return;
    try {
      const [meRes, favRes, ordRes] = await Promise.all([
        api.me(),
        api.getFavorites(),
        api.getOrders(),
      ]);
      setUser(meRes.user);
      if (meRes.user.role === 'merchant') setAuthModalRole(null);
      setFavoriteIds(favRes.favoriteIds);
      setOrders(ordRes.orders);
    } catch {
      setToken(null);
      setUser(null);
    }
  }, []);

  useEffect(() => {
    loadRestaurants();
  }, [loadRestaurants]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  // Real-time Server-Sent Events (SSE) sync for live order tracking
  useEffect(() => {
    const es = new EventSource('/api/events');
    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as { event: string; payload?: Order };
        if (msg.event === 'order:updated' && msg.payload) {
          const updated = msg.payload;
          setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
          setTrackedOrder((curr) => (curr && curr.id === updated.id ? updated : curr));
        }
      } catch {
        // ignore malformed messages
      }
    };
    return () => {
      es.close();
    };
  }, []);

  async function openRestaurant(r: Restaurant) {
    setSelectedRest(r);
    try {
      const res = await api.getRestaurant(r.id);
      setMenu(res.menu);
      setReviews(res.reviews || []);
    } catch {
      notify('Could not load restaurant menu');
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRest) return;
    if (!user) {
      setAuthModalRole('customer');
      return;
    }
    try {
      const res = await api.submitReview(selectedRest.id, reviewRating, reviewComment);
      setReviews(res.reviews);
      setSelectedRest(res.restaurant);
      setRestaurants((prev) => prev.map((r) => (r.id === res.restaurant.id ? res.restaurant : r)));
      setReviewComment('');
      notify('Thank you for your review!');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not post review');
    }
  }

  async function handleToggleFavorite(e: React.MouseEvent, restId: number) {
    e.stopPropagation();
    if (!user) {
      setAuthModalRole('customer');
      return;
    }
    const res = await api.toggleFavorite(restId);
    setFavoriteIds((prev) =>
      res.favorited ? [...prev, restId] : prev.filter((id) => id !== restId)
    );
  }

  function handleAddToCart(
    menuItem: MenuItem,
    quantity: number,
    selectedModifiers: { name: string; price: number }[]
  ) {
    if (!selectedRest) return;
    if (cart.length > 0 && cart[0].restaurant.id !== selectedRest.id) {
      if (!window.confirm(`Start a new cart from ${selectedRest.name}? Your current cart will be cleared.`)) {
        return;
      }
      setCart([]);
    }

    const modKey = selectedModifiers.map((m) => m.name).sort().join('|');
    const key = `${menuItem.id}__${modKey}`;

    setCart((prev) => {
      const base = prev.length > 0 && prev[0].restaurant.id !== selectedRest.id ? [] : prev;
      const existing = base.find((ci) => ci.key === key);
      if (existing) {
        return base.map((ci) => (ci.key === key ? { ...ci, quantity: ci.quantity + quantity } : ci));
      }
      return [...base, { key, restaurant: selectedRest, menuItem, quantity, selectedModifiers }];
    });
    setActiveItem(null);
    notify(`Added ${menuItem.name} to cart`);
  }

  function handleUpdateQty(key: string, delta: number) {
    setCart((prev) =>
      prev
        .map((ci) => (ci.key === key ? { ...ci, quantity: ci.quantity + delta } : ci))
        .filter((ci) => ci.quantity > 0)
    );
  }

  async function handleCheckout(payload: {
    deliveryAddress: string;
    tip: number;
    promoCode: string;
    notes: string;
  }) {
    if (!user) {
      setAuthModalRole('customer');
      return;
    }
    if (cart.length === 0) return;
    setBusy(true);
    try {
      const res = await api.createOrder({
        restaurantId: cart[0].restaurant.id,
        items: cart.map((ci) => ({
          menuItemId: ci.menuItem.id,
          quantity: ci.quantity,
          selectedModifiers: ci.selectedModifiers,
        })),
        deliveryAddress: payload.deliveryAddress,
        tip: payload.tip,
        promoCode: payload.promoCode,
        notes: payload.notes,
        diningMode,
      });
      setCart([]);
      setShowCart(false);
      setOrders((prev) => [res.order, ...prev]);
      setTrackedOrder(res.order);
      api.autoDispatchOrder(res.order.id).catch(() => {});
      notify(`Order #${res.order.id} placed! Live courier dispatched.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleAdvanceOrder(orderId: number) {
    setBusy(true);
    try {
      const res = await api.advanceOrder(orderId);
      setTrackedOrder(res.order);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update order');
    } finally {
      setBusy(false);
    }
  }

  const cartCount = cart.reduce((s, ci) => s + ci.quantity, 0);
  const activeOrder = orders.find((o) => o.status !== 'delivered' && o.status !== 'cancelled');
  const filteredRestaurants = restaurants.filter((r) => {
    if (onlyFast && r.delivery_time_min > 25) return false;
    if (onlyTopRated && r.rating < 4.8) return false;
    if (onlyFavorites && !favoriteIds.includes(r.id)) return false;
    return true;
  });

  async function handleAutoDispatch(orderId: number) {
    try {
      await api.autoDispatchOrder(orderId);
      notify('Live courier simulation started!');
    } catch {
      // ignore
    }
  }

  async function handleReorder(o: Order) {
    const rest = restaurants.find((r) => r.id === o.restaurant_id);
    if (!rest) return;
    setShowOrdersList(false);
    await openRestaurant(rest);
    notify(`Opened ${rest.name} — tap items to reorder`);
  }
  const sections = Array.from(new Set(menu.map((m) => m.section)));

  useEffect(() => {
    if (showMerchant) {
      window.history.replaceState(null, '', '/partner');
    } else if (window.location.pathname === '/partner') {
      window.history.replaceState(null, '', '/');
    }
  }, [showMerchant]);

  if (showMerchant && user?.role === 'merchant') {
    return (
      <PartnerDashboard
        onBackToStorefront={() => setShowMerchant(false)}
        onCatalogChanged={loadRestaurants}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] pb-20 text-stone-900 sm:pb-10">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-[#FAF8F5]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSelectedRest(null)}
              className="flex items-center gap-2 text-xl font-black tracking-tight text-stone-900"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-600 text-sm font-black text-white shadow-sm">
                <Utensils className="h-4 w-4" />
              </span>
              <span>
                Kiez<span className="text-orange-600">Eats</span>
              </span>
            </button>

            <div className="hidden rounded-full bg-zinc-100 p-1 text-xs font-bold lg:flex">
              <button
                onClick={() => setDiningMode('delivery')}
                className={`rounded-full px-3 py-1 transition ${
                  diningMode === 'delivery' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-500'
                }`}
              >
                Delivery
              </button>
              <button
                onClick={() => setDiningMode('pickup')}
                className={`rounded-full px-3 py-1 transition ${
                  diningMode === 'pickup' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-500'
                }`}
              >
                Pickup
              </button>
            </div>

            <div className="hidden items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800 md:flex">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-orange-600" />
              <select
                value={selectedAddress}
                onChange={(e) => setSelectedAddress(e.target.value)}
                className="bg-transparent text-xs font-semibold outline-none"
              >
                <option value="Hausotterplatz 4, 13409 Berlin">Hausotterplatz 4, Reinickendorf</option>
                <option value="Friedrichstraße 110, 10117 Berlin">Friedrichstraße 110, Mitte</option>
                <option value="Oranienstraße 42, 10969 Berlin">Oranienstraße 42, Kreuzberg</option>
                <option value="Kastanienallee 41, 10435 Berlin">Kastanienallee 41, Prenzlauer Berg</option>
              </select>
            </div>
          </div>

          <div className="relative hidden max-w-md flex-1 sm:block">
            <Search className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                if (selectedRest) setSelectedRest(null);
              }}
              placeholder="Search dishes, neighborhoods, restaurants..."
              className="w-full rounded-full bg-zinc-100 py-2.5 pr-4 pl-10 text-sm outline-none focus:ring-2 focus:ring-black"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (user?.role === 'merchant') setShowMerchant(true);
                else setAuthModalRole('merchant');
              }}
              className="hidden items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-800 hover:border-orange-400 sm:flex"
            >
              <Store className="h-3.5 w-3.5 text-orange-600" />
              Partner Portal
            </button>

            <motion.button
              key={cartCount}
              initial={{ scale: 0.94 }}
              animate={{ scale: 1 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => setShowCart(true)}
              className="flex items-center gap-2 rounded-full bg-orange-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-orange-700"
            >
              <ShoppingBag className="h-4 w-4" />
              <span>Cart ({cartCount})</span>
            </motion.button>

            {user ? (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowOrdersList(true)}
                  className="hidden items-center gap-1.5 rounded-full bg-zinc-100 px-3.5 py-2 text-xs font-bold text-zinc-800 hover:bg-zinc-200 sm:flex"
                >
                  <Receipt className="h-3.5 w-3.5" />
                  Orders
                </button>
                <button
                  onClick={() => {
                    setToken(null);
                    setUser(null);
                    setOrders([]);
                    notify('Signed out');
                  }}
                  title="Sign Out"
                  className="rounded-full bg-zinc-100 p-2 text-zinc-700 hover:bg-zinc-200"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => setAuthModalRole('customer')}
                className="rounded-full bg-zinc-100 px-4 py-2 text-xs font-bold text-zinc-900 hover:bg-zinc-200"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.95 }}
            className="fixed top-18 left-1/2 z-40 -translate-x-1/2 rounded-full bg-zinc-900 px-5 py-2.5 text-xs font-bold text-white shadow-xl"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      <main className="mx-auto max-w-7xl px-4 py-5">
        {!selectedRest ? (
          <>
            {/* Mobile Search */}
            <div className="relative mb-4 sm:hidden">
              <Search className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Uber Eats..."
                className="w-full rounded-full bg-zinc-100 py-2.5 pr-4 pl-10 text-sm outline-none"
              />
            </div>

            {/* Clean Neighborhood Banner */}
            <div className="mb-6 grid overflow-hidden rounded-2xl border border-stone-200 bg-white sm:grid-cols-[1.4fr_1fr]">
              <div className="flex flex-col justify-center p-6 sm:p-8">
                <span className="mb-2 text-xs font-bold tracking-wide text-orange-600 uppercase">
                  {diningMode === 'pickup' ? 'Self-Pickup · €0 Delivery' : `Delivering to ${selectedAddress}`}
                </span>
                <h1 className="text-2xl font-black tracking-tight text-stone-900 sm:text-3xl">
                  Local food from around your corner.
                </h1>
                <p className="mt-2 max-w-md text-sm text-stone-600">
                  Order directly from 10 Berlin kitchens. Use code{' '}
                  <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-xs font-bold text-stone-900">
                    KIEZ10
                  </span>{' '}
                  at checkout for €10 off.
                </p>
                <div className="mt-4 flex items-center gap-2">
                  <button
                    onClick={() => setViewMode(viewMode === 'grid' ? 'map' : 'grid')}
                    className="inline-flex items-center gap-2 rounded-xl bg-stone-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-stone-800"
                  >
                    {viewMode === 'grid' ? <MapIcon className="h-4 w-4" /> : <LayoutGrid className="h-4 w-4" />}
                    {viewMode === 'grid' ? 'View on Map' : 'Back to List'}
                  </button>
                </div>
              </div>
              <div className="hidden h-52 sm:block sm:h-auto">
                <img
                  src="https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=900&q=80"
                  alt="Berlin local dishes"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>

            {/* Categories */}
            <div className="no-scrollbar mb-5 flex gap-3 overflow-x-auto pb-1">
              {CATEGORIES.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  onClick={() => setCategory(id)}
                  className={`flex shrink-0 items-center gap-2.5 rounded-2xl border px-4 py-2.5 text-xs font-bold transition ${
                    category === id
                      ? 'border-orange-600 bg-orange-600 text-white shadow-sm'
                      : 'border-stone-200 bg-white text-stone-800 hover:border-orange-300 hover:bg-orange-50/50'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {/* Promotional Offers Strip */}
            <div className="no-scrollbar mb-6 flex gap-4 overflow-x-auto pb-1">
              {[
                {
                  title: '€10 off your first order',
                  subtitle: 'Use code KIEZ10 at checkout',
                  code: 'KIEZ10',
                  img: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=600&q=80',
                  filterCat: 'All',
                },
                {
                  title: '€0 delivery on fresh bowls',
                  subtitle: 'Use code FREEDEL · Green & Grain',
                  code: 'FREEDEL',
                  img: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80',
                  filterCat: 'Healthy',
                },
                {
                  title: 'Late-night Berlin Döner & Burgers',
                  subtitle: 'Hot & crispy in under 25 min',
                  code: 'EATS5',
                  img: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=600&q=80',
                  filterCat: 'Burgers',
                },
                {
                  title: 'Sourdough Pizza Night',
                  subtitle: 'Wood-fired in Neukölln & Mitte',
                  code: 'KIEZ10',
                  img: 'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=600&q=80',
                  filterCat: 'Pizza',
                },
                {
                  title: 'Fresh Sushi & Ramen',
                  subtitle: 'Save €5 with code EATS5',
                  code: 'EATS5',
                  img: 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?auto=format&fit=crop&w=600&q=80',
                  filterCat: 'Sushi',
                },
                {
                  title: 'Artisan Donuts & Oat Coffee',
                  subtitle: 'Delivered in 15 min · Free with FREEDEL',
                  code: 'FREEDEL',
                  img: 'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=600&q=80',
                  filterCat: 'Desserts',
                },
              ].map((promo) => (
                <div
                  key={promo.title}
                  onClick={() => {
                    setCategory(promo.filterCat);
                    navigator.clipboard?.writeText(promo.code).catch(() => {});
                    notify(`Promo code ${promo.code} copied!`);
                  }}
                  className="group relative flex h-32 w-72 shrink-0 cursor-pointer overflow-hidden rounded-2xl border border-stone-200 bg-stone-900 text-white shadow-sm sm:w-84"
                >
                  <img
                    src={promo.img}
                    alt={promo.title}
                    className="absolute inset-0 h-full w-full object-cover opacity-55 transition duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-stone-950/90 via-stone-950/55 to-transparent" />
                  <div className="relative flex flex-col justify-between p-4">
                    <span className="w-fit rounded-md bg-orange-600 px-2 py-0.5 text-[10px] font-extrabold tracking-wide uppercase">
                      {promo.code}
                    </span>
                    <div>
                      <div className="text-sm font-extrabold">{promo.title}</div>
                      <div className="text-xs text-stone-200">{promo.subtitle}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Featured Spotlight Row */}
            {category === 'All' && !search && restaurants.some((r) => r.is_featured) && (
              <div className="mb-7">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-lg font-black tracking-tight text-stone-900">Featured in Berlin</h2>
                  <span className="text-xs font-semibold text-stone-500">Top-rated neighborhood picks</span>
                </div>
                <div className="no-scrollbar flex gap-4 overflow-x-auto pb-2">
                  {restaurants
                    .filter((r) => r.is_featured)
                    .map((r) => (
                      <div
                        key={`feat-${r.id}`}
                        onClick={() => openRestaurant(r)}
                        className="group w-64 shrink-0 cursor-pointer overflow-hidden rounded-2xl border border-stone-200 bg-white transition hover:shadow-md"
                      >
                        <div className="relative h-32 w-full overflow-hidden bg-stone-100">
                          <img
                            src={r.image_url}
                            alt={r.name}
                            onError={handleImgError}
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                          <span className="absolute top-2.5 left-2.5 rounded-full bg-orange-600 px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                            Featured
                          </span>
                        </div>
                        <div className="p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-extrabold text-stone-900">{r.name}</span>
                            <span className="text-xs font-bold text-stone-800">★ {r.rating.toFixed(1)}</span>
                          </div>
                          <div className="mt-0.5 text-xs text-stone-500">
                            {r.delivery_time_min} min • €{r.delivery_fee.toFixed(2)} delivery
                          </div>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* Sort & Rich Filter Pills */}
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="mr-2 text-xl font-black tracking-tight text-zinc-900">
                  {category === 'All' ? 'All Berlin Kitchens' : `${category} in Berlin`} ({filteredRestaurants.length})
                </h2>
                <button
                  onClick={() => setOnlyFast((v) => !v)}
                  className={`flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold transition ${
                    onlyFast ? 'border-orange-600 bg-orange-50 text-orange-700' : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  <Flame className="h-3.5 w-3.5" />
                  Under 25 min
                </button>
                <button
                  onClick={() => setOnlyTopRated((v) => !v)}
                  className={`flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold transition ${
                    onlyTopRated ? 'border-amber-500 bg-amber-50 text-amber-700' : 'border-zinc-200 text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  <Star className="h-3.5 w-3.5" />
                  4.8+ Rated
                </button>
                <button
                  onClick={() => setOnlyFavorites((v) => !v)}
                  className={`flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold transition ${
                    onlyFavorites ? 'border-red-500 bg-red-50 text-red-600' : 'border-zinc-200 text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  <Heart className="h-3.5 w-3.5" />
                  Saved
                </button>
              </div>
              <div className="flex gap-2">
                {[
                  { id: 'recommended', label: 'Recommended' },
                  { id: 'rating', label: 'Top Rated' },
                  { id: 'fastest', label: 'Fastest' },
                  { id: 'fee', label: 'Lowest Fee' },
                ].map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setSort(s.id)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                      sort === s.id ? 'bg-stone-900 text-white' : 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Restaurant Grid OR Interactive Map */}
            {viewMode === 'map' ? (
              <RestaurantsMap restaurants={filteredRestaurants} onSelect={openRestaurant} />
            ) : loadingRestaurants ? (
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div key={n} className="overflow-hidden rounded-2xl border border-zinc-100 bg-white">
                    <div className="h-44 w-full animate-pulse bg-zinc-200" />
                    <div className="space-y-2 p-4">
                      <div className="h-4 w-2/3 animate-pulse rounded bg-zinc-200" />
                      <div className="h-3 w-1/2 animate-pulse rounded bg-zinc-100" />
                      <div className="h-3 w-1/3 animate-pulse rounded bg-zinc-100" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {filteredRestaurants.map((r, idx) => {
                const isFav = favoriteIds.includes(r.id);
                return (
                  <motion.div
                    key={r.id}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.04, duration: 0.25 }}
                    whileHover={{ y: -4 }}
                    onClick={() => openRestaurant(r)}
                    className="group cursor-pointer overflow-hidden rounded-2xl border border-zinc-100 bg-white transition hover:shadow-xl"
                  >
                    <div className="relative h-44 w-full overflow-hidden bg-zinc-100">
                      <img
                        src={r.image_url}
                        alt={r.name}
                        onError={handleImgError}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                      <button
                        onClick={(e) => handleToggleFavorite(e, r.id)}
                        className="absolute top-3 right-3 rounded-full bg-white/90 p-2 shadow-sm backdrop-blur-xs transition hover:scale-110"
                      >
                        <Heart className={`h-4 w-4 ${isFav ? 'fill-red-500 text-red-500' : 'text-zinc-700'}`} />
                      </button>
                      <div className="absolute bottom-3 left-3 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-zinc-900 shadow-xs">
                        {r.delivery_time_min}–{r.delivery_time_min + 10} min
                      </div>
                    </div>

                    <div className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-extrabold text-zinc-900">{r.name}</h3>
                        <div className="flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-bold">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          <span>{r.rating.toFixed(1)}</span>
                        </div>
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-500">{r.cuisine}</p>
                      <div className="mt-2 flex items-center gap-2 text-xs font-semibold text-zinc-700">
                        <span>€{r.delivery_fee.toFixed(2)} Delivery Fee</span>
                        <span>•</span>
                        <span>Min €{r.min_order}</span>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
            )}
          </>
        ) : (
          /* Restaurant Menu View */
          <div>
            <button
              onClick={() => setSelectedRest(null)}
              className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-4 py-2 text-xs font-bold text-zinc-900 hover:bg-zinc-200"
            >
              <ArrowLeft className="h-4 w-4" />
              All Restaurants
            </button>

            <div className="relative mb-6 h-56 overflow-hidden rounded-3xl bg-zinc-100 sm:h-64">
              <img src={selectedRest.image_url} alt={selectedRest.name} className="h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
              <div className="absolute right-6 bottom-5 left-6 text-white">
                <h1 className="text-2xl font-black sm:text-3xl">{selectedRest.name}</h1>
                <p className="mt-1 text-xs text-zinc-200 sm:text-sm">
                  ⭐ {selectedRest.rating.toFixed(1)} ({selectedRest.review_count}+) • {selectedRest.cuisine} •{' '}
                  {selectedRest.delivery_time_min} min • €{selectedRest.delivery_fee.toFixed(2)} delivery
                </p>
              </div>
            </div>

            <div className="space-y-8">
              {sections.map((section) => (
                <div key={section}>
                  <h2 className="mb-3 text-lg font-extrabold text-zinc-900">{section}</h2>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {menu
                      .filter((m) => m.section === section)
                      .map((item) => (
                        <div
                          key={item.id}
                          onClick={() => item.is_available && setActiveItem(item)}
                          className={`flex justify-between gap-4 rounded-2xl border border-zinc-200 p-4 transition ${
                            item.is_available
                              ? 'cursor-pointer hover:border-black hover:shadow-sm'
                              : 'cursor-not-allowed opacity-50'
                          }`}
                        >
                          <div className="flex flex-1 flex-col justify-between">
                            <div>
                              <div className="flex items-center gap-2">
                                <h3 className="text-sm font-bold text-zinc-900">{item.name}</h3>
                                {!item.is_available && (
                                  <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-600">
                                    Sold Out
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 line-clamp-2 text-xs text-zinc-500">{item.description}</p>
                            </div>
                            <div className="mt-2 text-sm font-extrabold text-zinc-900">€{item.price.toFixed(2)}</div>
                          </div>
                          <img
                            src={item.image_url}
                            alt={item.name}
                            onError={handleImgError}
                            className="h-24 w-24 shrink-0 rounded-xl bg-zinc-100 object-cover"
                          />
                        </div>
                      ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Customer Reviews */}
            <div className="mt-10 border-t border-zinc-100 pt-8">
              <div className="mb-4 flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-orange-600" />
                <h2 className="text-lg font-extrabold text-zinc-900">
                  Customer Reviews ({reviews.length})
                </h2>
              </div>

              <form onSubmit={handleSubmitReview} className="mb-6 flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 sm:flex-row sm:items-center">
                <select
                  value={reviewRating}
                  onChange={(e) => setReviewRating(Number(e.target.value))}
                  className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-bold outline-none"
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {'⭐'.repeat(n)} ({n}/5)
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Share your experience with this restaurant..."
                  className="flex-1 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-black"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-black px-5 py-2 text-xs font-bold text-white hover:bg-zinc-800"
                >
                  Post Review
                </button>
              </form>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {reviews.map((rev) => (
                  <div key={rev.id} className="rounded-2xl border border-zinc-100 bg-white p-4 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-zinc-900">{rev.author_name}</span>
                      <span className="text-xs font-bold text-amber-500">{'★'.repeat(rev.rating)}</span>
                    </div>
                    <p className="mt-1.5 text-xs text-zinc-600">{rev.comment}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Active Order Floating Banner */}
      {activeOrder && !trackedOrder && (
        <div className="fixed right-4 bottom-20 left-4 z-30 mx-auto max-w-md sm:bottom-5">
          <button
            onClick={() => setTrackedOrder(activeOrder)}
            className="flex w-full items-center justify-between rounded-2xl bg-zinc-900 px-5 py-3.5 text-left text-white shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-orange-600 text-white">
                <Clock className="h-4 w-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-orange-400 uppercase">{activeOrder.status.replace('_', ' ')}</div>
                <div className="text-sm font-bold">{activeOrder.restaurant?.name}</div>
              </div>
            </div>
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">Track Live</span>
          </button>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav className="fixed right-0 bottom-0 left-0 z-30 flex items-center justify-around border-t border-zinc-200 bg-white py-2 sm:hidden">
        <button
          onClick={() => setSelectedRest(null)}
          className="flex flex-col items-center gap-0.5 text-[11px] font-bold text-zinc-900"
        >
          <Home className="h-5 w-5" />
          Home
        </button>
        <button
          onClick={() => setShowCart(true)}
          className="flex flex-col items-center gap-0.5 text-[11px] font-bold text-zinc-600"
        >
          <ShoppingBag className="h-5 w-5" />
          Cart ({cartCount})
        </button>
        <button
          onClick={() => (user ? setShowOrdersList(true) : setAuthModalRole('customer'))}
          className="flex flex-col items-center gap-0.5 text-[11px] font-bold text-zinc-600"
        >
          <Receipt className="h-5 w-5" />
          Orders
        </button>
        <button
          onClick={() => (user ? (user.role === 'merchant' ? setShowMerchant(true) : setShowOrdersList(true)) : setAuthModalRole('customer'))}
          className="flex flex-col items-center gap-0.5 text-[11px] font-bold text-zinc-600"
        >
          <UserIcon className="h-5 w-5" />
          {user ? 'Account' : 'Sign In'}
        </button>
      </nav>

      {/* Modals */}
      {authModalRole && (
        <AuthModal
          defaultRole={authModalRole}
          onClose={() => setAuthModalRole(null)}
          onSuccess={(u) => {
            setUser(u);
            setAuthModalRole(null);
            loadSession();
            if (u.role === 'merchant') setShowMerchant(true);
            notify(`Welcome, ${u.name}!`);
          }}
        />
      )}

      <AnimatePresence>
        {activeItem && (
          <ItemModal item={activeItem} onClose={() => setActiveItem(null)} onAdd={handleAddToCart} />
        )}

        {showCart && (
          <CartDrawer
            items={cart}
            defaultAddress={selectedAddress || user?.default_address || 'Hausotterplatz 4, 13409 Berlin'}
            diningMode={diningMode}
            onClose={() => setShowCart(false)}
            onUpdateQty={handleUpdateQty}
            onRemove={(key) => setCart((prev) => prev.filter((ci) => ci.key !== key))}
            onCheckout={handleCheckout}
            submitting={busy}
          />
        )}

        {trackedOrder && (
          <OrderTrackerModal
            order={trackedOrder}
            onClose={() => setTrackedOrder(null)}
            onAdvance={handleAdvanceOrder}
            onAutoDispatch={handleAutoDispatch}
            advancing={busy}
          />
        )}
      </AnimatePresence>



      {showOrdersList && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[80vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
              <h2 className="text-lg font-extrabold">Your Orders</h2>
              <button onClick={() => setShowOrdersList(false)} className="text-sm font-bold text-zinc-500">
                Close
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {orders.length === 0 ? (
                <p className="py-8 text-center text-sm text-zinc-500">No orders placed yet.</p>
              ) : (
                orders.map((o) => (
                  <div
                    key={o.id}
                    onClick={() => {
                      setShowOrdersList(false);
                      setTrackedOrder(o);
                    }}
                    className="cursor-pointer rounded-xl border border-zinc-200 p-4 hover:border-black"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-zinc-900">{o.restaurant?.name || `Order #${o.id}`}</span>
                      <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-zinc-700">
                        {o.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-zinc-500">
                      <span>
                        {o.items.length} items • €{o.total.toFixed(2)} • Click to track
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleReorder(o);
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-1 font-bold text-zinc-800 hover:bg-zinc-200"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reorder
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
