import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { httpServer } from '../src/server.js';

let baseUrl = '';

test.before(async () => {
  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => {
      const addr = httpServer.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise<void>((resolve, reject) => {
    httpServer.close((err) => (err ? reject(err) : resolve()));
  });
});

test('GET /api/health returns ok', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const data = (await res.json()) as { status: string; service: string };
  assert.equal(data.status, 'ok');
  assert.equal(data.service, 'kiezeats');
});

test('GET /api/restaurants returns seeded restaurants and supports category filter', async () => {
  const resAll = await fetch(`${baseUrl}/api/restaurants`);
  assert.equal(resAll.status, 200);
  const allData = (await resAll.json()) as { restaurants: { id: number; category: string }[] };
  assert.ok(allData.restaurants.length >= 7);

  const resPizza = await fetch(`${baseUrl}/api/restaurants?category=Pizza`);
  const pizzaData = (await resPizza.json()) as { restaurants: { category: string }[] };
  assert.ok(pizzaData.restaurants.length >= 1);
  assert.ok(pizzaData.restaurants.every((r) => r.category === 'Pizza'));
});

test('Customer login, order checkout with promo code, and live order advance', async () => {
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'demo@ubereats.com', password: 'eats1234' }),
  });
  assert.equal(loginRes.status, 200);
  const { token } = (await loginRes.json()) as { token: string };
  assert.ok(token);

  // Customer should be forbidden from merchant overview
  const merchForbidden = await fetch(`${baseUrl}/api/merchant/overview`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(merchForbidden.status, 403);

  // Fetch restaurant menu
  const restRes = await fetch(`${baseUrl}/api/restaurants/1`);
  const { restaurant, menu } = (await restRes.json()) as {
    restaurant: { id: number; delivery_fee: number };
    menu: { id: number; price: number }[];
  };
  assert.ok(menu.length > 0);

  // Place order with EATS5 promo
  const orderRes = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      restaurantId: restaurant.id,
      items: [{ menuItemId: menu[0].id, quantity: 2, selectedModifiers: [] }],
      deliveryAddress: 'Alexanderplatz 1, Berlin',
      tip: 2,
      promoCode: 'EATS5',
    }),
  });
  assert.equal(orderRes.status, 201);
  const { order } = (await orderRes.json()) as {
    order: { id: number; status: string; discount: number; total: number };
  };
  assert.equal(order.status, 'placed');
  assert.equal(order.discount, 5);
  assert.ok(order.total > 0);

  // Advance order status
  const advRes = await fetch(`${baseUrl}/api/orders/${order.id}/advance`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(advRes.status, 200);
  const advData = (await advRes.json()) as { order: { status: string } };
  assert.equal(advData.order.status, 'preparing');
});
