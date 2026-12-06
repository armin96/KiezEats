const TOKEN_KEY = 'ubereats_auth_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string; user: import('./types').User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (name: string, email: string, password: string, address?: string) =>
    request<{ token: string; user: import('./types').User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, address }),
    }),

  me: () => request<{ user: import('./types').User }>('/api/auth/me'),

  getRestaurants: (params: { category?: string; q?: string; sort?: string }) => {
    const qs = new URLSearchParams();
    if (params.category) qs.set('category', params.category);
    if (params.q) qs.set('q', params.q);
    if (params.sort) qs.set('sort', params.sort);
    return request<{ restaurants: import('./types').Restaurant[] }>(`/api/restaurants?${qs.toString()}`);
  },

  getRestaurant: (id: number) =>
    request<{
      restaurant: import('./types').Restaurant;
      menu: import('./types').MenuItem[];
      reviews: import('./types').Review[];
    }>(`/api/restaurants/${id}`),

  submitReview: (restaurantId: number, rating: number, comment: string) =>
    request<{ restaurant: import('./types').Restaurant; reviews: import('./types').Review[] }>(
      `/api/restaurants/${restaurantId}/reviews`,
      { method: 'POST', body: JSON.stringify({ rating, comment }) }
    ),

  getFavorites: () => request<{ favoriteIds: number[] }>('/api/favorites'),
  toggleFavorite: (restaurantId: number) =>
    request<{ favorited: boolean }>(`/api/favorites/${restaurantId}/toggle`, { method: 'POST' }),

  getOrders: () => request<{ orders: import('./types').Order[] }>('/api/orders'),
  getOrder: (id: number) => request<{ order: import('./types').Order }>(`/api/orders/${id}`),

  createOrder: (payload: {
    restaurantId: number;
    items: { menuItemId: number; quantity: number; selectedModifiers: { name: string; price: number }[] }[];
    deliveryAddress: string;
    tip: number;
    promoCode?: string;
    notes?: string;
    diningMode?: 'delivery' | 'pickup';
  }) =>
    request<{ order: import('./types').Order }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  advanceOrder: (id: number) =>
    request<{ order: import('./types').Order }>(`/api/orders/${id}/advance`, { method: 'POST' }),

  autoDispatchOrder: (id: number) =>
    request<{ started: boolean }>(`/api/orders/${id}/auto-dispatch`, { method: 'POST' }),

  getMerchantOverview: () =>
    request<{
      orders: import('./types').Order[];
      restaurants: import('./types').Restaurant[];
      menuItems: (import('./types').MenuItem & { restaurant_name: string })[];
      stats: { total_orders: number; gross_revenue: number; active_orders: number };
    }>('/api/merchant/overview'),

  toggleRestaurant: (id: number) =>
    request<{ is_open: boolean }>(`/api/merchant/restaurants/${id}/toggle`, { method: 'POST' }),

  createRestaurant: (payload: {
    name: string;
    cuisine: string;
    category: string;
    delivery_time_min: number;
    delivery_fee: number;
    address: string;
  }) =>
    request<{ restaurant: import('./types').Restaurant }>('/api/merchant/restaurants', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createMenuItem: (payload: {
    restaurantId: number;
    section: string;
    name: string;
    description: string;
    price: number;
  }) =>
    request<{ item: import('./types').MenuItem & { restaurant_name: string } }>('/api/merchant/menu', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  toggleMenuItem: (itemId: number) =>
    request<{ is_available: boolean }>(`/api/merchant/menu/${itemId}/toggle`, { method: 'POST' }),

  updateMenuItem: (itemId: number, payload: { price?: number; name?: string }) =>
    request<{ item: import('./types').MenuItem & { restaurant_name: string } }>(`/api/merchant/menu/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteMenuItem: (itemId: number) =>
    request<{ ok: boolean }>(`/api/merchant/menu/${itemId}`, { method: 'DELETE' }),
};
