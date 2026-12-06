import express, { type Response as ExpressResponse } from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';
import { requireAuth, requireMerchant, signToken, type AuthenticatedRequest } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const app = express();
export const httpServer = http.createServer(app);
const sseClients = new Set<ExpressResponse>();

function broadcastEvent(event: string, payload: unknown) {
  const data = `data: ${JSON.stringify({ event, payload })}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(data);
    } catch {
      sseClients.delete(client);
    }
  }
}

const PORT = Number(process.env.PORT) || 3200;

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'kiezeats', timestamp: new Date().toISOString() });
});

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ event: 'connected' })}\n\n`);

  sseClients.add(res);
  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
      sseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.delete(res);
  });
});

function getSafeUser(userId: number) {
  return db
    .prepare(
      `SELECT id, name, email, role, default_address, default_lat, default_lng, payment_method, uber_cash_eur, created_at
       FROM users WHERE id = ?`
    )
    .get(userId);
}

const BERLIN_ADDRESS_COORDS: Record<string, [number, number]> = {
  'Hausotterplatz 4, 13409 Berlin': [52.56964, 13.37499],
  'Friedrichstraße 110, 10117 Berlin': [52.5234, 13.3879],
  'Oranienstraße 42, 10969 Berlin': [52.5015, 13.4184],
  'Kastanienallee 41, 10435 Berlin': [52.5369, 13.4105],
};

async function fetchStreetRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): Promise<[number, number][]> {
  if (process.env.NODE_ENV !== 'test') {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      const url = `https://router.project-osrm.org/route/v1/cycling/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok) {
        const data = (await res.json()) as {
          routes?: { geometry?: { coordinates?: [number, number][] } }[];
        };
        const coords = data.routes?.[0]?.geometry?.coordinates;
        if (coords && coords.length >= 2) {
          return coords.map(([lng, lat]) => [lat, lng]);
        }
      }
    } catch {
      // Fallback below
    }
  }
  // Multi-turn grid fallback (never a single straight diagonal)
  const midLat = (fromLat + toLat) / 2;
  const midLng = (fromLng + toLng) / 2;
  return [
    [fromLat, fromLng],
    [midLat, fromLng],
    [midLat, midLng],
    [toLat, midLng],
    [toLat, toLng],
  ];
}

// ==========================================
// AUTH
// ==========================================
app.post('/api/auth/register', (req, res) => {
  const { name, email, password, address } = req.body ?? {};
  if (!name || !email || !password) {
    res.status(400).json({ error: 'Name, email, and password are required' });
    return;
  }
  const normalized = String(email).trim().toLowerCase();
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(normalized)) {
    res.status(409).json({ error: 'Account already exists' });
    return;
  }
  const hash = bcrypt.hashSync(String(password), 10);
  const result = db
    .prepare(
      `INSERT INTO users (name, email, password_hash, role, default_address, uber_cash_eur)
       VALUES (?, ?, ?, 'customer', ?, 10.0)`
    )
    .run(String(name).trim(), normalized, hash, address ? String(address).trim() : 'Friedrichstraße 110, 10117 Berlin');
  const userId = Number(result.lastInsertRowid);
  const token = signToken({ userId, email: normalized, role: 'customer' });
  res.status(201).json({ token, user: getSafeUser(userId) });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body ?? {};
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }
  const normalized = String(email).trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(normalized) as
    | { id: number; email: string; password_hash: string; role: 'customer' | 'merchant' }
    | undefined;
  if (!row || !bcrypt.compareSync(String(password), row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }
  const token = signToken({ userId: row.id, email: row.email, role: row.role });
  res.json({ token, user: getSafeUser(row.id) });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: getSafeUser(req.user!.userId) });
});

// ==========================================
// RESTAURANTS & MENUS
// ==========================================
app.get('/api/restaurants', (req, res) => {
  const { category, q, sort } = req.query;
  let query = 'SELECT * FROM restaurants WHERE is_open = 1';
  const params: string[] = [];

  if (category && category !== 'All') {
    query += ' AND category = ?';
    params.push(String(category));
  }
  if (q) {
    query += ' AND (LOWER(name) LIKE ? OR LOWER(cuisine) LIKE ? OR LOWER(category) LIKE ?)';
    const like = `%${String(q).trim().toLowerCase()}%`;
    params.push(like, like, like);
  }

  if (sort === 'rating') {
    query += ' ORDER BY rating DESC';
  } else if (sort === 'fastest') {
    query += ' ORDER BY delivery_time_min ASC';
  } else if (sort === 'fee') {
    query += ' ORDER BY delivery_fee ASC';
  } else {
    query += ' ORDER BY is_featured DESC, rating DESC';
  }

  const restaurants = db.prepare(query).all(...params);
  res.json({ restaurants });
});

app.get('/api/restaurants/:id', (req, res) => {
  const id = Number(req.params.id);
  const restaurant = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(id);
  if (!restaurant) {
    res.status(404).json({ error: 'Restaurant not found' });
    return;
  }
  const menu = db
    .prepare('SELECT * FROM menu_items WHERE restaurant_id = ? ORDER BY is_popular DESC, id ASC')
    .all(id);
  const reviews = db
    .prepare('SELECT * FROM reviews WHERE restaurant_id = ? ORDER BY id DESC LIMIT 20')
    .all(id);
  res.json({ restaurant, menu, reviews });
});

app.post('/api/restaurants/:id/reviews', requireAuth, (req: AuthenticatedRequest, res) => {
  const restId = Number(req.params.id);
  const { rating, comment } = req.body ?? {};
  const numRating = Math.min(5, Math.max(1, Number(rating) || 5));
  if (!comment || !String(comment).trim()) {
    res.status(400).json({ error: 'Review comment is required' });
    return;
  }

  const user = db.prepare('SELECT name FROM users WHERE id = ?').get(req.user!.userId) as { name: string } | undefined;
  db.prepare(
    `INSERT INTO reviews (restaurant_id, user_id, author_name, rating, comment) VALUES (?, ?, ?, ?, ?)`
  ).run(restId, req.user!.userId, user?.name || 'Customer', numRating, String(comment).trim());

  // Recalculate restaurant rating & review count
  const agg = db
    .prepare('SELECT AVG(rating) as avg_rating, COUNT(*) as cnt FROM reviews WHERE restaurant_id = ?')
    .get(restId) as { avg_rating: number; cnt: number };

  db.prepare('UPDATE restaurants SET rating = ?, review_count = review_count + 1 WHERE id = ?').run(
    Number((agg.avg_rating || 4.8).toFixed(1)),
    restId
  );

  const restaurant = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(restId);
  const reviews = db.prepare('SELECT * FROM reviews WHERE restaurant_id = ? ORDER BY id DESC LIMIT 20').all(restId);
  res.status(201).json({ restaurant, reviews });
});

// ==========================================
// FAVORITES
// ==========================================
app.get('/api/favorites', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT restaurant_id FROM favorites WHERE user_id = ?')
    .all(req.user!.userId) as { restaurant_id: number }[];
  res.json({ favoriteIds: rows.map((r) => r.restaurant_id) });
});

app.post('/api/favorites/:restaurantId/toggle', requireAuth, (req: AuthenticatedRequest, res) => {
  const restId = Number(req.params.restaurantId);
  const existing = db
    .prepare('SELECT 1 FROM favorites WHERE user_id = ? AND restaurant_id = ?')
    .get(req.user!.userId, restId);
  if (existing) {
    db.prepare('DELETE FROM favorites WHERE user_id = ? AND restaurant_id = ?').run(req.user!.userId, restId);
    res.json({ favorited: false });
  } else {
    db.prepare('INSERT INTO favorites (user_id, restaurant_id) VALUES (?, ?)').run(req.user!.userId, restId);
    res.json({ favorited: true });
  }
});

// ==========================================
// ORDERS & LIVE TRACKING
// ==========================================
const PROMO_CODES: Record<string, { type: 'amount' | 'free_delivery'; value: number }> = {
  KIEZ10: { type: 'amount', value: 10 },
  UBER10: { type: 'amount', value: 10 },
  EATS5: { type: 'amount', value: 5 },
  FREEDEL: { type: 'free_delivery', value: 0 },
};

function enrichOrder(order: any) {
  if (!order) return null;
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
  const restaurant = db
    .prepare('SELECT id, name, image_url, address, lat, lng, delivery_time_min FROM restaurants WHERE id = ?')
    .get(order.restaurant_id);
  return { ...order, items, restaurant };
}

app.get('/api/orders', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 20')
    .all(req.user!.userId) as any[];
  res.json({ orders: rows.map(enrichOrder) });
});

app.get('/api/orders/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const order = db
    .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
    .get(Number(req.params.id), req.user!.userId);
  if (!order) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }
  res.json({ order: enrichOrder(order) });
});

app.post('/api/orders', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.userId;
  const { restaurantId, items, deliveryAddress, tip, promoCode, notes, diningMode } = req.body ?? {};

  if (!restaurantId || !Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Restaurant and at least one menu item are required' });
    return;
  }

  const restaurant = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(Number(restaurantId)) as any;
  if (!restaurant) {
    res.status(404).json({ error: 'Restaurant not found' });
    return;
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as any;

  let subtotal = 0;
  const preparedItems: {
    menuItemId: number;
    name: string;
    unitPrice: number;
    quantity: number;
    modifiersJson: string;
    lineTotal: number;
  }[] = [];

  for (const cartItem of items) {
    const dbItem = db
      .prepare('SELECT * FROM menu_items WHERE id = ? AND restaurant_id = ?')
      .get(Number(cartItem.menuItemId), restaurant.id) as any;
    if (!dbItem || !dbItem.is_available) {
      res.status(400).json({ error: `Item is unavailable` });
      return;
    }
    const qty = Math.max(1, Number(cartItem.quantity) || 1);
    const modifiers: { name: string; price: number }[] = Array.isArray(cartItem.selectedModifiers)
      ? cartItem.selectedModifiers
      : [];
    const modSum = modifiers.reduce((s, m) => s + (Number(m.price) || 0), 0);
    const unitPrice = Number((dbItem.price + modSum).toFixed(2));
    const lineTotal = Number((unitPrice * qty).toFixed(2));
    subtotal += lineTotal;
    preparedItems.push({
      menuItemId: dbItem.id,
      name: dbItem.name,
      unitPrice,
      quantity: qty,
      modifiersJson: JSON.stringify(modifiers),
      lineTotal,
    });
  }

  subtotal = Number(subtotal.toFixed(2));
  let deliveryFee = diningMode === 'pickup' ? 0 : Number(restaurant.delivery_fee);
  const serviceFee = Number(Math.min(2.99, Math.max(0.99, subtotal * 0.08)).toFixed(2));
  const tipAmount = Math.max(0, Number(tip) || 0);
  let discount = 0;
  const normalizedPromo = promoCode ? String(promoCode).trim().toUpperCase() : null;

  if (normalizedPromo && PROMO_CODES[normalizedPromo]) {
    const promo = PROMO_CODES[normalizedPromo];
    if (promo.type === 'free_delivery') {
      discount = deliveryFee;
      deliveryFee = 0;
    } else {
      discount = Math.min(subtotal, promo.value);
    }
  }

  const total = Number(Math.max(0, subtotal + deliveryFee + serviceFee + tipAmount - discount).toFixed(2));
  const couriers = ['Lukas M.', 'Sofia K.', 'Jonas B.', 'Mia W.'];
  const courierName = couriers[Math.floor(Math.random() * couriers.length)];

  const resolvedAddress = deliveryAddress ? String(deliveryAddress).trim() : user.default_address;
  const [destLat, destLng] = BERLIN_ADDRESS_COORDS[resolvedAddress] || [user.default_lat, user.default_lng];
  const streetRoute = await fetchStreetRoute(restaurant.lat, restaurant.lng, destLat, destLng);

  const orderRes = db
    .prepare(
      `INSERT INTO orders (user_id, restaurant_id, status, delivery_address, delivery_lat, delivery_lng, courier_name, courier_lat, courier_lng, subtotal, delivery_fee, service_fee, tip, discount, total, promo_code, notes, route_json)
       VALUES (?, ?, 'placed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      userId,
      restaurant.id,
      resolvedAddress,
      destLat,
      destLng,
      courierName,
      restaurant.lat,
      restaurant.lng,
      subtotal,
      deliveryFee,
      serviceFee,
      tipAmount,
      discount,
      total,
      normalizedPromo,
      notes ? String(notes).trim() : '',
      JSON.stringify(streetRoute)
    );

  const orderId = Number(orderRes.lastInsertRowid);
  const insOrderItem = db.prepare(
    `INSERT INTO order_items (order_id, menu_item_id, name, unit_price, quantity, selected_modifiers_json, line_total)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  for (const pi of preparedItems) {
    insOrderItem.run(orderId, pi.menuItemId, pi.name, pi.unitPrice, pi.quantity, pi.modifiersJson, pi.lineTotal);
  }

  const created = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  const enriched = enrichOrder(created);
  broadcastEvent('order:created', enriched);
  res.status(201).json({ order: enriched });
});

const STATUS_FLOW = ['placed', 'preparing', 'picked_up', 'arriving', 'delivered'] as const;

app.post('/api/orders/:id/advance', requireAuth, (req: AuthenticatedRequest, res) => {
  const orderId = Number(req.params.id);
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as any;
  if (!order) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }
  if (order.user_id !== req.user!.userId && req.user!.role !== 'merchant') {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const idx = STATUS_FLOW.indexOf(order.status);
  if (idx === -1 || idx >= STATUS_FLOW.length - 1) {
    res.json({ order: enrichOrder(order) });
    return;
  }

  const nextStatus = STATUS_FLOW[idx + 1];
  let nextLat = order.courier_lat;
  let nextLng = order.courier_lng;

  let routePoints: [number, number][] = [];
  try {
    routePoints = JSON.parse(order.route_json || '[]');
  } catch {
    routePoints = [];
  }

  if (nextStatus === 'picked_up') {
    if (routePoints.length >= 3) {
      [nextLat, nextLng] = routePoints[Math.floor(routePoints.length * 0.35)];
    } else {
      nextLat = order.courier_lat + (order.delivery_lat - order.courier_lat) * 0.35;
      nextLng = order.courier_lng + (order.delivery_lng - order.courier_lng) * 0.35;
    }
  } else if (nextStatus === 'arriving') {
    if (routePoints.length >= 3) {
      [nextLat, nextLng] = routePoints[Math.floor(routePoints.length * 0.78)];
    } else {
      nextLat = order.courier_lat + (order.delivery_lat - order.courier_lat) * 0.75;
      nextLng = order.courier_lng + (order.delivery_lng - order.courier_lng) * 0.75;
    }
  } else if (nextStatus === 'delivered') {
    nextLat = order.delivery_lat;
    nextLng = order.delivery_lng;
  }

  db.prepare(
    `UPDATE orders SET status = ?, courier_lat = ?, courier_lng = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(nextStatus, nextLat, nextLng, orderId);

  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  const enriched = enrichOrder(updated);
  broadcastEvent('order:updated', enriched);
  res.json({ order: enriched });
});

// Live automatic courier dispatch simulation over WebSockets
const activeSimulations = new Set<number>();

app.post('/api/orders/:id/auto-dispatch', requireAuth, (req: AuthenticatedRequest, res) => {
  const orderId = Number(req.params.id);
  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(orderId, req.user!.userId) as any;
  if (!order) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }
  if (order.status === 'delivered' || activeSimulations.has(orderId)) {
    res.json({ started: false, order: enrichOrder(order) });
    return;
  }

  activeSimulations.add(orderId);
  const restaurant = db.prepare('SELECT lat, lng FROM restaurants WHERE id = ?').get(order.restaurant_id) as {
    lat: number;
    lng: number;
  };

  let routePoints: [number, number][] = [];
  try {
    routePoints = JSON.parse(order.route_json || '[]');
  } catch {
    routePoints = [];
  }
  if (routePoints.length < 2) {
    routePoints = [
      [restaurant.lat, restaurant.lng],
      [order.delivery_lat, order.delivery_lng],
    ];
  }

  let step = 0;
  const totalSteps = 14;
  const timer = setInterval(() => {
    step += 1;
    const current = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as any;
    if (!current || current.status === 'delivered' || step > totalSteps) {
      clearInterval(timer);
      activeSimulations.delete(orderId);
      return;
    }

    let nextStatus = current.status;
    let nextLat = current.courier_lat;
    let nextLng = current.courier_lng;

    if (step === 1) {
      nextStatus = 'preparing';
    } else if (step >= 2 && step < totalSteps) {
      nextStatus = step >= totalSteps - 3 ? 'arriving' : 'picked_up';
      const progress = (step - 1) / (totalSteps - 1);
      const routeIdx = Math.min(
        routePoints.length - 1,
        Math.floor(progress * (routePoints.length - 1))
      );
      [nextLat, nextLng] = routePoints[routeIdx];
    } else if (step === totalSteps) {
      nextStatus = 'delivered';
      nextLat = current.delivery_lat;
      nextLng = current.delivery_lng;
    }

    db.prepare(
      `UPDATE orders SET status = ?, courier_lat = ?, courier_lng = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(nextStatus, nextLat, nextLng, orderId);

    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    broadcastEvent('order:updated', enrichOrder(updated));

    if (nextStatus === 'delivered') {
      clearInterval(timer);
      activeSimulations.delete(orderId);
    }
  }, 1400);

  res.json({ started: true });
});

// ==========================================
// MERCHANT / PARTNER OPS
// ==========================================
app.get('/api/merchant/overview', requireAuth, requireMerchant, (_req, res) => {
  const orders = db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 30').all() as any[];
  const restaurants = db.prepare('SELECT * FROM restaurants ORDER BY id ASC').all();
  const menuItems = db
    .prepare(
      `SELECT m.*, r.name as restaurant_name
       FROM menu_items m JOIN restaurants r ON r.id = m.restaurant_id
       ORDER BY r.id ASC, m.id ASC`
    )
    .all();
  const stats = db
    .prepare(
      `SELECT
         COUNT(*) as total_orders,
         COALESCE(SUM(total), 0) as gross_revenue,
         SUM(CASE WHEN status NOT IN ('delivered', 'cancelled') THEN 1 ELSE 0 END) as active_orders
       FROM orders`
    )
    .get();
  res.json({ orders: orders.map(enrichOrder), restaurants, menuItems, stats });
});

app.post('/api/merchant/restaurants/:id/toggle', requireAuth, requireMerchant, (req, res) => {
  const id = Number(req.params.id);
  const rest = db.prepare('SELECT is_open FROM restaurants WHERE id = ?').get(id) as { is_open: number } | undefined;
  if (!rest) {
    res.status(404).json({ error: 'Restaurant not found' });
    return;
  }
  const next = rest.is_open ? 0 : 1;
  db.prepare('UPDATE restaurants SET is_open = ? WHERE id = ?').run(next, id);
  res.json({ is_open: Boolean(next) });
});

app.post('/api/merchant/restaurants', requireAuth, requireMerchant, (req, res) => {
  const { name, cuisine, category, delivery_time_min, delivery_fee, address, image_url } = req.body ?? {};
  if (!name || !cuisine || !category) {
    res.status(400).json({ error: 'Name, cuisine, and category are required' });
    return;
  }
  const result = db
    .prepare(
      `INSERT INTO restaurants (name, cuisine, category, rating, review_count, delivery_time_min, delivery_fee, min_order, image_url, address, lat, lng, is_featured, is_open)
       VALUES (?, ?, ?, 4.8, 1, ?, ?, 10, ?, ?, 52.52, 13.405, 0, 1)`
    )
    .run(
      String(name).trim(),
      String(cuisine).trim(),
      String(category).trim(),
      Number(delivery_time_min) || 25,
      Number(delivery_fee) || 1.49,
      image_url || 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=900&q=80',
      address || 'Berlin Mitte'
    );
  const created = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(Number(result.lastInsertRowid));
  res.status(201).json({ restaurant: created });
});

app.post('/api/merchant/menu', requireAuth, requireMerchant, (req, res) => {
  const { restaurantId, section, name, description, price, image_url } = req.body ?? {};
  if (!restaurantId || !name || !price) {
    res.status(400).json({ error: 'Restaurant, dish name, and price are required' });
    return;
  }
  const result = db
    .prepare(
      `INSERT INTO menu_items (restaurant_id, section, name, description, price, image_url, is_popular, is_available, modifiers_json)
       VALUES (?, ?, ?, ?, ?, ?, 0, 1, '[]')`
    )
    .run(
      Number(restaurantId),
      section || 'Mains',
      String(name).trim(),
      description || 'Freshly prepared in Berlin',
      Number(price),
      image_url || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=500&q=80'
    );
  const created = db
    .prepare(
      `SELECT m.*, r.name as restaurant_name FROM menu_items m JOIN restaurants r ON r.id = m.restaurant_id WHERE m.id = ?`
    )
    .get(Number(result.lastInsertRowid));
  res.status(201).json({ item: created });
});

app.post('/api/merchant/menu/:itemId/toggle', requireAuth, requireMerchant, (req, res) => {
  const itemId = Number(req.params.itemId);
  const item = db.prepare('SELECT is_available FROM menu_items WHERE id = ?').get(itemId) as
    | { is_available: number }
    | undefined;
  if (!item) {
    res.status(404).json({ error: 'Item not found' });
    return;
  }
  const next = item.is_available ? 0 : 1;
  db.prepare('UPDATE menu_items SET is_available = ? WHERE id = ?').run(next, itemId);
  res.json({ is_available: Boolean(next) });
});

app.patch('/api/merchant/menu/:itemId', requireAuth, requireMerchant, (req, res) => {
  const itemId = Number(req.params.itemId);
  const { price, name } = req.body ?? {};
  const existing = db.prepare('SELECT id FROM menu_items WHERE id = ?').get(itemId);
  if (!existing) {
    res.status(404).json({ error: 'Item not found' });
    return;
  }
  if (typeof price === 'number' && price > 0) {
    db.prepare('UPDATE menu_items SET price = ? WHERE id = ?').run(Number(price.toFixed(2)), itemId);
  }
  if (typeof name === 'string' && name.trim()) {
    db.prepare('UPDATE menu_items SET name = ? WHERE id = ?').run(name.trim(), itemId);
  }
  const updated = db
    .prepare(
      `SELECT m.*, r.name as restaurant_name FROM menu_items m JOIN restaurants r ON r.id = m.restaurant_id WHERE m.id = ?`
    )
    .get(itemId);
  res.json({ item: updated });
});

app.delete('/api/merchant/menu/:itemId', requireAuth, requireMerchant, (req, res) => {
  const itemId = Number(req.params.itemId);
  db.prepare('DELETE FROM menu_items WHERE id = ?').run(itemId);
  res.json({ ok: true });
});

// Serve built React app
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist, { index: false }));
  app.get('/assets/{*splat}', (_req, res) => {
    res.status(404).end();
  });
  app.get('/{*splat}', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

if (process.env.NODE_ENV !== 'test') {
  httpServer.listen(PORT, () => {
    console.log(`=======================================================`);
    console.log(`🍽️  KiezEats Platform running on http://localhost:${PORT}`);
    console.log(`🔌 WebSocket Live Tracking active on ws://localhost:${PORT}/ws`);
    console.log(`📦 SQLite Database (ubereats.db) active with WAL mode`);
    console.log(`=======================================================`);
  });
}
