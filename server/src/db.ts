import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'ubereats.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'merchant')),
    default_address TEXT NOT NULL DEFAULT 'Friedrichstraße 110, 10117 Berlin',
    default_lat REAL NOT NULL DEFAULT 52.5234,
    default_lng REAL NOT NULL DEFAULT 13.3879,
    payment_method TEXT NOT NULL DEFAULT 'Apple Pay •••• 4242',
    uber_cash_eur REAL NOT NULL DEFAULT 10.0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS restaurants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    cuisine TEXT NOT NULL,
    category TEXT NOT NULL,
    rating REAL NOT NULL DEFAULT 4.7,
    review_count INTEGER NOT NULL DEFAULT 250,
    delivery_time_min INTEGER NOT NULL DEFAULT 25,
    delivery_fee REAL NOT NULL DEFAULT 1.99,
    min_order REAL NOT NULL DEFAULT 10.0,
    image_url TEXT NOT NULL,
    address TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    is_featured INTEGER NOT NULL DEFAULT 0,
    is_open INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS menu_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    section TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    price REAL NOT NULL,
    image_url TEXT NOT NULL,
    is_popular INTEGER NOT NULL DEFAULT 0,
    is_available INTEGER NOT NULL DEFAULT 1,
    modifiers_json TEXT NOT NULL DEFAULT '[]'
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id),
    status TEXT NOT NULL DEFAULT 'placed' CHECK (status IN ('placed', 'preparing', 'picked_up', 'arriving', 'delivered', 'cancelled')),
    delivery_address TEXT NOT NULL,
    delivery_lat REAL NOT NULL,
    delivery_lng REAL NOT NULL,
    courier_name TEXT NOT NULL DEFAULT 'Lukas M.',
    courier_lat REAL NOT NULL,
    courier_lng REAL NOT NULL,
    subtotal REAL NOT NULL,
    delivery_fee REAL NOT NULL,
    service_fee REAL NOT NULL,
    tip REAL NOT NULL DEFAULT 0,
    discount REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL,
    promo_code TEXT,
    notes TEXT DEFAULT '',
    route_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    menu_item_id INTEGER NOT NULL REFERENCES menu_items(id),
    name TEXT NOT NULL,
    unit_price REAL NOT NULL,
    quantity INTEGER NOT NULL,
    selected_modifiers_json TEXT NOT NULL DEFAULT '[]',
    line_total REAL NOT NULL
  );

  CREATE TABLE IF NOT EXISTS favorites (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, restaurant_id)
  );

  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id),
    author_name TEXT NOT NULL,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

try {
  db.exec(`ALTER TABLE orders ADD COLUMN route_json TEXT NOT NULL DEFAULT '[]';`);
} catch {
  // column already exists
}

function seedDatabase() {
  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number };
  if (userCount.c === 0) {
    const custHash = bcrypt.hashSync('eats1234', 10);
    const merchHash = bcrypt.hashSync('merchant1234', 10);

    const insUser = db.prepare(
      `INSERT INTO users (name, email, password_hash, role, default_address, default_lat, default_lng, uber_cash_eur)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insUser.run('Emma Meyer', 'demo@ubereats.com', custHash, 'customer', 'Friedrichstraße 110, 10117 Berlin', 52.5234, 13.3879, 12.0);
    insUser.run('Restaurant Partner', 'merchant@ubereats.com', merchHash, 'merchant', 'Torstraße 94, 10119 Berlin', 52.5285, 13.4012, 0.0);
  }

  const restCount = db.prepare('SELECT COUNT(*) as c FROM restaurants').get() as { c: number };
  if (restCount.c < 18) {
    const restaurants = [
      {
        name: 'Burgermeister Mitte',
        cuisine: 'Burgers • American • Fast Food',
        category: 'Burgers',
        rating: 4.8,
        review_count: 1420,
        delivery_time_min: 20,
        delivery_fee: 1.49,
        min_order: 10,
        image_url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=80',
        address: 'Oranienburger Str. 52, Berlin',
        lat: 52.5255,
        lng: 13.3935,
        is_featured: 1,
        items: [
          ['Popular', 'Meisterburger', 'Double smashed beef patty, aged cheddar, grilled onions, house burger sauce', 10.9, 'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=500&q=80', 1, [
            { title: 'Make it a Meal', options: [{ name: 'Burger Only', price: 0 }, { name: 'Combo + Fries & Drink', price: 4.5 }] },
            { title: 'Add Extras', options: [{ name: 'Extra Cheddar', price: 1.2 }, { name: 'Crispy Bacon', price: 1.8 }, { name: 'Jalapeños', price: 0.9 }] },
          ]],
          ['Popular', 'Chili Cheese Burger', 'Juicy beef patty, jalapeño cheese sauce, pickled chilies', 11.4, 'https://images.unsplash.com/photo-1571091718767-18b5b1457add?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Burgers', 'Hausfreund BBQ Bacon', 'Smoked beef patty, crispy bacon, onion rings, smoky BBQ glaze', 12.2, 'https://images.unsplash.com/photo-1553979459-d2229ba7433b?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Burgers', 'Truffle Mushroom Swiss', 'Beef patty, sautéed mushrooms, Swiss cheese, truffle mayo', 12.8, 'https://images.unsplash.com/photo-1586190848861-99aa4a171e90?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Burgers', 'Crispy Tofu Burger (Vegan)', 'Crispy herb tofu patty, vegan cheddar, pickled red onions', 10.5, 'https://images.unsplash.com/photo-1520072959219-c595dc870360?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Sides', 'Chili Cheese Fries', 'Crispy golden fries topped with warm chili cheese sauce', 5.9, 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Sides', 'Sweet Potato Fries', 'Served with rosemary garlic dip', 5.4, 'https://images.unsplash.com/photo-1630384060421-cb20d0e0649d?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Drinks', 'Craft Cola 0.33L', 'Chilled craft cola in glass bottle', 3.2, 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?auto=format&fit=crop&w=500&q=80', 0, []],
        ],
      },
      {
        name: 'Gazzo Neapolitan Pizza',
        cuisine: 'Pizza • Italian • Sourdough',
        category: 'Pizza',
        rating: 4.9,
        review_count: 890,
        delivery_time_min: 25,
        delivery_fee: 1.99,
        min_order: 12,
        image_url: 'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=900&q=80',
        address: 'Hobrechtstraße 57, Berlin',
        lat: 52.4955,
        lng: 13.4251,
        is_featured: 1,
        items: [
          ['Popular', 'Margherita DOP', 'San Marzano tomato sauce, fior di latte, fresh basil, olive oil', 12.5, 'https://images.unsplash.com/photo-1595854341625-f33ee10dbf94?auto=format&fit=crop&w=500&q=80', 1, [
            { title: 'Crust Style', options: [{ name: 'Classic Sourdough', price: 0 }, { name: 'Gluten-Free Crust', price: 2.5 }] },
            { title: 'Extras', options: [{ name: 'Burrata Ball', price: 3.5 }, { name: 'Chili Oil', price: 0.8 }] },
          ]],
          ['Popular', 'Diavola Piccante', 'Spicy Calabrian salami, mozzarella, oregano, chili honey', 14.9, 'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Pizzas', 'Truffle Bianca', 'White cream base, roasted mushrooms, fior di latte, black truffle oil', 15.9, 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Pizzas', 'Prosciutto e Rucola', 'Parma ham, wild rocket, aged parmesan shavings', 15.5, 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Starters', 'Focaccia Rosmarino', 'Wood-fired sourdough focaccia with sea salt & olive oil', 6.0, 'https://images.unsplash.com/photo-1573140401552-3fab0b24306f?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Desserts', 'Homemade Tiramisu', 'Espresso-soaked ladyfingers with mascarpone cream', 6.5, 'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Drinks', 'San Pellegrino Aranciata', 'Sparkling Italian blood orange soda', 3.4, 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=500&q=80', 0, []],
        ],
      },
      {
        name: 'Kuchi Sushi & Ramen',
        cuisine: 'Sushi • Japanese • Ramen',
        category: 'Sushi',
        rating: 4.7,
        review_count: 640,
        delivery_time_min: 30,
        delivery_fee: 2.49,
        min_order: 15,
        image_url: 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?auto=format&fit=crop&w=900&q=80',
        address: 'Kantstraße 30, Berlin',
        lat: 52.5065,
        lng: 13.3218,
        is_featured: 1,
        items: [
          ['Popular', 'Salmon Avocado Box (16 pcs)', '8x Sake Maki, 4x Salmon Nigiri, 4x Spicy Salmon Inside-Out', 18.9, 'https://images.unsplash.com/photo-1553621042-f6e147245754?auto=format&fit=crop&w=500&q=80', 1, [
            { title: 'Soy Sauce', options: [{ name: 'Classic Soy', price: 0 }, { name: 'Low Sodium', price: 0 }] },
          ]],
          ['Sushi', 'Dragon Roll (8 pcs)', 'Tempura shrimp, avocado, unagi glaze, sesame', 14.9, 'https://images.unsplash.com/photo-1617196034796-73dfa7b1fd56?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Sushi', 'Crispy Chicken Roll (8 pcs)', 'Panko chicken, cucumber, spicy mayo, teriyaki', 12.5, 'https://images.unsplash.com/photo-1579584425555-c3ce17fd4351?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Ramen', 'Tonkotsu Ramen', '12-hour pork broth, chashu, ajitama egg, scallions, nori', 15.5, 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Ramen', 'Spicy Miso Ramen', 'Rich miso broth, minced pork, corn, bamboo shoots, chili oil', 14.9, 'https://images.unsplash.com/photo-1591814468924-caf88d1232e1?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Starters', 'Steamed Edamame', 'With flaky sea salt', 4.9, 'https://images.unsplash.com/photo-1615361200141-f45040f367be?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Starters', 'Pork Gyoza (6 pcs)', 'Pan-seared dumplings with ponzu dipping sauce', 6.9, 'https://images.unsplash.com/photo-1496116218417-1a781b1c416c?auto=format&fit=crop&w=500&q=80', 1, []],
        ],
      },
      {
        name: 'Green & Grain Bowls',
        cuisine: 'Healthy • Salads • Vegan',
        category: 'Healthy',
        rating: 4.8,
        review_count: 410,
        delivery_time_min: 18,
        delivery_fee: 0.99,
        min_order: 10,
        image_url: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=900&q=80',
        address: 'Torstraße 114, Berlin',
        lat: 52.5295,
        lng: 13.3921,
        is_featured: 0,
        items: [
          ['Popular', 'Avocado Quinoa Power Bowl', 'Organic quinoa, roasted sweet potato, avocado, kale, tahini dressing', 13.2, 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=500&q=80', 1, [
            { title: 'Add Protein', options: [{ name: 'No Extra Protein', price: 0 }, { name: 'Grilled Chicken', price: 3.5 }, { name: 'Crispy Tofu', price: 2.8 }] },
          ]],
          ['Bowls', 'Teriyaki Salmon Poke', 'Sushi rice, Norwegian salmon, edamame, mango, wakame, sesame', 15.9, 'https://images.unsplash.com/photo-1546069901-d5bfd2cbfb1f?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Bowls', 'Mediterranean Falafel Bowl', 'Warm falafel, hummus, tabbouleh, cherry tomatoes, pita', 12.4, 'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Smoothies', 'Green Matcha Glow', 'Spinach, mango, oat milk, ceremonial matcha', 5.8, 'https://images.unsplash.com/photo-1610970881699-44a5587cabec?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Smoothies', 'Berry Protein Shake', 'Blueberries, banana, almond milk, plant protein', 6.2, 'https://images.unsplash.com/photo-1553530666-ba11a7da3888?auto=format&fit=crop&w=500&q=80', 0, []],
        ],
      },
      {
        name: 'Bangkok Street Kitchen',
        cuisine: 'Thai • Noodles • Curry',
        category: 'Asian',
        rating: 4.6,
        review_count: 520,
        delivery_time_min: 27,
        delivery_fee: 1.99,
        min_order: 12,
        image_url: 'https://images.unsplash.com/photo-1559314809-0d155014e29e?auto=format&fit=crop&w=900&q=80',
        address: 'Simon-Dach-Str. 18, Berlin',
        lat: 52.5091,
        lng: 13.4552,
        is_featured: 0,
        items: [
          ['Popular', 'Pad Thai Classic', 'Stir-fried rice noodles, tamarind sauce, egg, peanuts, lime', 12.9, 'https://images.unsplash.com/photo-1559314809-0d155014e29e?auto=format&fit=crop&w=500&q=80', 1, [
            { title: 'Protein', options: [{ name: 'Crispy Tofu', price: 0 }, { name: 'Chicken Breast', price: 2.0 }, { name: 'Tiger Prawns', price: 3.5 }] },
          ]],
          ['Curries', 'Green Curry Chicken', 'Coconut milk, Thai basil, bamboo shoots, jasmine rice', 13.9, 'https://images.unsplash.com/photo-1455619452474-d2be8b1e70cd?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Curries', 'Massaman Beef Curry', 'Slow-cooked beef, potatoes, roasted peanuts, jasmine rice', 15.2, 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Starters', 'Tom Kha Gai Soup', 'Creamy coconut galangal soup with mushrooms & lemongrass', 6.5, 'https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Desserts', 'Mango Sticky Rice', 'Sweet coconut sticky rice with ripe mango slices', 6.9, 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=500&q=80', 1, []],
        ],
      },
      {
        name: 'Taqueria El Barrio',
        cuisine: 'Mexican • Tacos • Burritos',
        category: 'Mexican',
        rating: 4.7,
        review_count: 375,
        delivery_time_min: 22,
        delivery_fee: 1.49,
        min_order: 10,
        image_url: 'https://images.unsplash.com/photo-1565299585323-38d6b0865b47?auto=format&fit=crop&w=900&q=80',
        address: 'Kastanienallee 41, Berlin',
        lat: 52.5369,
        lng: 13.4105,
        is_featured: 0,
        items: [
          ['Popular', 'Birria Tacos (3 pcs)', 'Slow-braised beef, melted cheese, cilantro, onion & consommé dip', 13.5, 'https://images.unsplash.com/photo-1551504734-5ee1c4a1479b?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Burritos', 'Carne Asada Burrito', 'Grilled steak, black beans, cilantro rice, guacamole, pico de gallo', 13.9, 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Tacos', 'Al Pastor Pork Tacos (3 pcs)', 'Marinated pork, grilled pineapple, salsa verde', 12.2, 'https://images.unsplash.com/photo-1599974579688-8dbdd335c77f?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Sides', 'Fresh Guacamole & Chips', 'Avocado, lime, tomato, coriander with warm tortilla chips', 6.9, 'https://images.unsplash.com/photo-1600891964599-f61ba0e24092?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Drinks', 'Jarritos Lime', 'Authentic Mexican lime soda', 3.5, 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=500&q=80', 0, []],
        ],
      },
      {
        name: 'Brammibal’s Donuts & Coffee',
        cuisine: 'Desserts • Coffee • Bakery',
        category: 'Desserts',
        rating: 4.9,
        review_count: 980,
        delivery_time_min: 15,
        delivery_fee: 0.99,
        min_order: 8,
        image_url: 'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=900&q=80',
        address: 'Alte Schönhauser Str. 5, Berlin',
        lat: 52.5262,
        lng: 13.4081,
        is_featured: 1,
        items: [
          ['Popular', 'Box of 4 Assorted Donuts', 'Salted Caramel, Lotus Biscoff, Chocolate Hazelnut & Strawberry Glaze', 14.0, 'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Donuts', 'Box of 6 Party Donuts', 'Chef’s selection of 6 freshly glazed artisan donuts', 19.5, 'https://images.unsplash.com/photo-1527515545081-5db817172677?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Coffee', 'Iced Oat Flat White', 'Double espresso over ice with creamy barista oat milk', 4.5, 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Coffee', 'Caramel Macchiato', 'Espresso, steamed milk, house salted caramel drizzle', 4.9, 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=500&q=80', 0, []],
        ],
      },
      {
        name: 'Mustafa’s Gemüse Kebap',
        cuisine: 'Turkish • Döner • Street Food',
        category: 'Burgers',
        rating: 4.8,
        review_count: 2310,
        delivery_time_min: 22,
        delivery_fee: 1.49,
        min_order: 8,
        image_url: 'https://images.unsplash.com/photo-1529006557810-274b9b2fc783?auto=format&fit=crop&w=900&q=80',
        address: 'Mehringdamm 32, Berlin',
        lat: 52.4938,
        lng: 13.3881,
        is_featured: 1,
        items: [
          ['Popular', 'Original Chicken Gemüse Kebap', 'Crispy roasted chicken, grilled veggies, feta, lemon, garlic & herb sauce', 8.5, 'https://images.unsplash.com/photo-1529006557810-274b9b2fc783?auto=format&fit=crop&w=500&q=80', 1, [
            { title: 'Sauce', options: [{ name: 'Kräuter + Knoblauch', price: 0 }, { name: 'Scharf (Spicy)', price: 0 }] },
          ]],
          ['Popular', 'Gemüse Dürüm Wrap', 'Rolled flatbread with chicken, roasted vegetables, feta & sauces', 9.5, 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Sides', 'Halloumi Fries', 'Crispy fried Cypriot halloumi with mint yogurt dip', 6.2, 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Drinks', 'Ayran 0.25L', 'Chilled traditional salted yogurt drink', 2.5, 'https://images.unsplash.com/photo-1553530666-ba11a7da3888?auto=format&fit=crop&w=500&q=80', 0, []],
        ],
      },
      {
        name: 'Seoul Fried Chicken',
        cuisine: 'Korean • Fried Chicken • Asian',
        category: 'Asian',
        rating: 4.8,
        review_count: 490,
        delivery_time_min: 24,
        delivery_fee: 1.99,
        min_order: 12,
        image_url: 'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=900&q=80',
        address: 'Rosenthaler Str. 24, Berlin',
        lat: 52.5268,
        lng: 13.4023,
        is_featured: 0,
        items: [
          ['Popular', 'Yangnyeom Crispy Chicken (8 pcs)', 'Double-fried chicken glazed in sweet & spicy gochujang sauce', 14.5, 'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Mains', 'Soy Garlic Wings (10 pcs)', 'Crispy wings tossed in caramelized soy garlic glaze', 13.9, 'https://images.unsplash.com/photo-1567620832903-9fc6debc209f?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Sides', 'Kimchi Loaded Fries', 'Waffle fries, grilled kimchi, cheddar, sriracha mayo', 6.9, 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=500&q=80', 0, []],
        ],
      },
      {
        name: 'Bombay Curry House',
        cuisine: 'Indian • Curry • Naan',
        category: 'Asian',
        rating: 4.7,
        review_count: 615,
        delivery_time_min: 29,
        delivery_fee: 1.49,
        min_order: 12,
        image_url: 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=900&q=80',
        address: 'Linienstraße 89, Berlin',
        lat: 52.5276,
        lng: 13.3965,
        is_featured: 0,
        items: [
          ['Popular', 'Butter Chicken & Basmati Rice', 'Tandoori chicken simmered in creamy tomato fenugreek sauce', 14.9, 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Curries', 'Palak Paneer', 'Cottage cheese cubes in spiced spinach gravy with basmati rice', 13.5, 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Sides', 'Garlic Butter Naan (2 pcs)', 'Freshly baked tandoori flatbread brushed with garlic ghee', 4.5, 'https://images.unsplash.com/photo-1573140401552-3fab0b24306f?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Drinks', 'Mango Lassi', 'Sweet Alphonso mango yogurt smoothie', 4.2, 'https://images.unsplash.com/photo-1553530666-ba11a7da3888?auto=format&fit=crop&w=500&q=80', 0, []],
        ],
      },
    ];
  const extraRestaurants = [
      {
        name: 'Kreuzberg Smash & Fries',
        cuisine: 'Burgers • Smash • Shakes',
        category: 'Burgers',
        rating: 4.8,
        review_count: 740,
        delivery_time_min: 19,
        delivery_fee: 1.49,
        min_order: 10,
        image_url: 'https://images.unsplash.com/photo-1551782450-a2132b4ba21d?auto=format&fit=crop&w=900&q=80',
        address: 'Kottbusser Damm 19, Berlin',
        lat: 52.4951,
        lng: 13.4189,
        is_featured: 1,
        items: [
          ['Popular', 'Double Oklahoma Onion Smash', 'Lacy crispy beef patties, shaved onions, American cheese, pickles', 11.9, 'https://images.unsplash.com/photo-1551782450-a2132b4ba21d?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Burgers', 'Hot Honey Chicken Burger', 'Buttermilk fried chicken thigh, hot honey glaze, slaw', 11.5, 'https://images.unsplash.com/photo-1606755962773-d324e0a13086?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Burgers', 'Classic Cheeseburger', 'Single smashed patty, cheddar, ketchup, mustard, pickles', 8.9, 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Sides', 'Parmesan Truffle Fries', 'Hand-cut fries, aged parmesan, parsley, garlic aioli', 5.8, 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Shakes', 'Salted Caramel Milkshake', 'Creamy vanilla bean ice cream spun with salted caramel', 5.5, 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?auto=format&fit=crop&w=500&q=80', 0, []],
        ],
      },
      {
        name: 'Standard Serious Pizza',
        cuisine: 'Pizza • Sourdough • Italian',
        category: 'Pizza',
        rating: 4.8,
        review_count: 1120,
        delivery_time_min: 24,
        delivery_fee: 1.99,
        min_order: 12,
        image_url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=900&q=80',
        address: 'Templiner Str. 7, Berlin',
        lat: 52.5324,
        lng: 13.4041,
        is_featured: 1,
        items: [
          ['Popular', 'Nduja & Burrata', 'Spicy Calabrian nduja, San Marzano tomato, fresh burrata', 16.5, 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Pizzas', 'Quattro Formaggi', 'Fior di latte, gorgonzola, fontina, parmigiano reggiano', 14.9, 'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Pizzas', 'Marinara Classica (Vegan)', 'San Marzano tomatoes, roasted garlic, wild oregano, EVOO', 10.9, 'https://images.unsplash.com/photo-1595854341625-f33ee10dbf94?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Pizzas', 'Funghi & Thyme', 'Cremini mushrooms, mozzarella, lemon thyme, black pepper', 14.2, 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Drinks', 'Chinotto Craft Soda', 'Classic Italian bitter citrus soda', 3.5, 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=500&q=80', 0, []],
        ],
      },
      {
        name: 'Osteria Mitte Pasta Bar',
        cuisine: 'Italian • Fresh Pasta • Wine',
        category: 'Pizza',
        rating: 4.7,
        review_count: 460,
        delivery_time_min: 28,
        delivery_fee: 1.99,
        min_order: 14,
        image_url: 'https://images.unsplash.com/photo-1621996346565-e3d64642797e?auto=format&fit=crop&w=900&q=80',
        address: 'Invalidenstraße 112, Berlin',
        lat: 52.5305,
        lng: 13.3832,
        is_featured: 0,
        items: [
          ['Popular', 'Truffle Tagliatelle', 'Fresh egg pasta, black truffle butter, aged parmesan', 16.9, 'https://images.unsplash.com/photo-1621996346565-e3d64642797e?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Pasta', 'Rigatoni alla Vodka', 'Creamy spiced tomato vodka sauce, basil, chili flakes', 14.5, 'https://images.unsplash.com/photo-1563379926898-05f4575a45d8?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Pasta', 'Spaghetti Carbonara Romana', 'Guanciale, pecorino romano, black pepper, egg yolk', 14.9, 'https://images.unsplash.com/photo-1612874742237-6526221588e3?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Desserts', 'Panna Cotta Berry', 'Vanilla bean cream with macerated berries', 6.2, 'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?auto=format&fit=crop&w=500&q=80', 0, []],
        ],
      },
      {
        name: 'Dudu31 Sushi & Sashimi',
        cuisine: 'Sushi • Fusion • Japanese',
        category: 'Sushi',
        rating: 4.9,
        review_count: 830,
        delivery_time_min: 26,
        delivery_fee: 2.49,
        min_order: 15,
        image_url: 'https://images.unsplash.com/photo-1553621042-f6e147245754?auto=format&fit=crop&w=900&q=80',
        address: 'Bleibtreustraße 31, Berlin',
        lat: 52.5021,
        lng: 13.3204,
        is_featured: 1,
        items: [
          ['Popular', 'Chef Omakase Box (20 pcs)', 'Assorted nigiri, sashimi & signature inside-out rolls', 26.5, 'https://images.unsplash.com/photo-1553621042-f6e147245754?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Sushi', 'Tuna Tataki Roll (8 pcs)', 'Seared bluefin tuna, avocado, yuzu kosho mayo', 15.9, 'https://images.unsplash.com/photo-1617196034796-73dfa7b1fd56?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Sushi', 'Vegan Mango Avocado Roll', 'Fresh mango, avocado, cucumber, toasted sesame', 10.9, 'https://images.unsplash.com/photo-1579584425555-c3ce17fd4351?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Starters', 'Miso Soup & Wakame', 'Silken tofu, wakame seaweed, scallions', 4.5, 'https://images.unsplash.com/photo-1615361200141-f45040f367be?auto=format&fit=crop&w=500&q=80', 0, []],
        ],
      },
      {
        name: 'Cocolo Ramen X-Berg',
        cuisine: 'Ramen • Japanese • Izakaya',
        category: 'Sushi',
        rating: 4.8,
        review_count: 950,
        delivery_time_min: 23,
        delivery_fee: 1.99,
        min_order: 12,
        image_url: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=900&q=80',
        address: 'Paul-Lincke-Ufer 39, Berlin',
        lat: 52.4958,
        lng: 13.4285,
        is_featured: 0,
        items: [
          ['Popular', 'Shoyu Ramen', 'Clear chicken & dashi broth, chashu pork, soft egg, menma', 14.5, 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Ramen', 'Vegan Tantanmen', 'Creamy sesame broth, spiced soy mince, pak choi', 14.2, 'https://images.unsplash.com/photo-1591814468924-caf88d1232e1?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Sides', 'Karaage Fried Chicken', 'Japanese ginger-soy crispy chicken with yuzu mayo', 7.9, 'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=500&q=80', 0, []],
        ],
      },
      {
        name: 'Hummus & Friends Mitte',
        cuisine: 'Healthy • Middle Eastern • Vegan',
        category: 'Healthy',
        rating: 4.8,
        review_count: 680,
        delivery_time_min: 19,
        delivery_fee: 1.29,
        min_order: 10,
        image_url: 'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=900&q=80',
        address: 'Oranienburger Str. 27, Berlin',
        lat: 52.5249,
        lng: 13.3947,
        is_featured: 0,
        items: [
          ['Popular', 'Shakshuka & Warm Pita', 'Poached eggs in spiced tomato pepper sauce with tahini & pita', 12.9, 'https://images.unsplash.com/photo-1590412200988-a436970781fa?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Bowls', 'Sabich Hummus Plate', 'Creamy hummus, roasted eggplant, boiled egg, amba, pita', 11.9, 'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Sides', 'Crispy Cauliflower & Tahini', 'Roasted cauliflower florets with pomegranate & herbs', 7.5, 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=500&q=80', 0, []],
        ],
      },
      {
        name: 'Santa Maria Taqueria',
        cuisine: 'Mexican • Tacos • Margaritas',
        category: 'Mexican',
        rating: 4.7,
        review_count: 590,
        delivery_time_min: 21,
        delivery_fee: 1.49,
        min_order: 10,
        image_url: 'https://images.unsplash.com/photo-1551504734-5ee1c4a1479b?auto=format&fit=crop&w=900&q=80',
        address: 'Oranienstraße 170, Berlin',
        lat: 52.5009,
        lng: 13.4211,
        is_featured: 0,
        items: [
          ['Popular', 'Chicken Tinga Quesadilla', 'Melted Oaxaca cheese, smoky chipotle chicken, crema', 11.9, 'https://images.unsplash.com/photo-1565299585323-38d6b0865b47?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Tacos', 'Baja Crispy Fish Tacos (3 pcs)', 'Beer-battered cod, cabbage slaw, chipotle lime crema', 13.9, 'https://images.unsplash.com/photo-1551504734-5ee1c4a1479b?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Bowls', 'Black Bean Burrito Bowl', 'Cilantro lime rice, black beans, corn salsa, guacamole', 12.5, 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=500&q=80', 0, []],
        ],
      },
      {
        name: 'Zeit für Brot & Coffee',
        cuisine: 'Bakery • Cinnamon Rolls • Coffee',
        category: 'Desserts',
        rating: 4.9,
        review_count: 1580,
        delivery_time_min: 16,
        delivery_fee: 0.99,
        min_order: 8,
        image_url: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=900&q=80',
        address: 'Alte Schönhauser Str. 4, Berlin',
        lat: 52.5261,
        lng: 13.4079,
        is_featured: 1,
        items: [
          ['Popular', 'Classic Cinnamon Schnecke (2 pcs)', 'Warm organic yeast rolls swirled with Ceylon cinnamon', 8.2, 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Bakery', 'White Chocolate Raspberry Roll', 'Soft brioche roll glazed with white chocolate & berries', 4.8, 'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=500&q=80', 1, []],
          ['Coffee', 'Double Cappuccino (Oat)', 'Organic single-origin espresso with steamed oat milk', 4.4, 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=500&q=80', 0, []],
          ['Coffee', 'Matcha Iced Latte', 'Ceremonial Uji matcha over ice with oat milk', 4.9, 'https://images.unsplash.com/photo-1610970881699-44a5587cabec?auto=format&fit=crop&w=500&q=80', 0, []],
        ],
      },
    ];

    const allRestaurants = [...restaurants, ...extraRestaurants];
    const checkRest = db.prepare('SELECT id FROM restaurants WHERE name = ?');
    const insRest = db.prepare(
      `INSERT INTO restaurants (name, cuisine, category, rating, review_count, delivery_time_min, delivery_fee, min_order, image_url, address, lat, lng, is_featured)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insItem = db.prepare(
      `INSERT INTO menu_items (restaurant_id, section, name, description, price, image_url, is_popular, modifiers_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const r of allRestaurants) {
      if (checkRest.get(r.name)) continue;
      const res = insRest.run(
        r.name,
        r.cuisine,
        r.category,
        r.rating,
        r.review_count,
        r.delivery_time_min,
        r.delivery_fee,
        r.min_order,
        r.image_url,
        r.address,
        r.lat,
        r.lng,
        r.is_featured
      );
      const restId = Number(res.lastInsertRowid);
      for (const item of r.items) {
        const [section, name, desc, price, img, pop, mods] = item as [
          string,
          string,
          string,
          number,
          string,
          number,
          unknown[]
        ];
        insItem.run(restId, section, name, desc, price, img, pop, JSON.stringify(mods));
      }
    }

    const revCount = db.prepare('SELECT COUNT(*) as c FROM reviews').get() as { c: number };
    if (revCount.c === 0) {
      const insReview = db.prepare(
        `INSERT INTO reviews (restaurant_id, user_id, author_name, rating, comment) VALUES (?, 1, ?, ?, ?)`
      );
      insReview.run(1, 'Lukas S.', 5, 'Best smashed burger in Mitte! Arrived piping hot in 18 minutes.');
      insReview.run(1, 'Hannah K.', 5, 'Chili cheese fries are unbeatable.');
      insReview.run(2, 'Marco R.', 5, 'Authentic Neapolitan sourdough crust — tastes just like Naples.');
      insReview.run(3, 'Yuki T.', 5, 'Super fresh salmon and rich Tonkotsu broth.');
      insReview.run(4, 'Elena M.', 5, 'Crisp greens and generous avocado portion.');
    }
  }
}

seedDatabase();
