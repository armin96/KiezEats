import json
import os
import sqlite3
import threading
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

import bcrypt

SERVER_DIR = Path(__file__).resolve().parent.parent
DB_PATH = os.environ.get("DB_PATH") or str(SERVER_DIR / "ubereats.db")
os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)

_lock = threading.RLock()
_conn = sqlite3.connect(DB_PATH, check_same_thread=False)
_conn.row_factory = sqlite3.Row
_conn.execute("PRAGMA journal_mode = WAL;")
_conn.execute("PRAGMA foreign_keys = ON;")


def _rows_to_dicts(rows: Iterable[sqlite3.Row]) -> List[Dict[str, Any]]:
    return [dict(r) for r in rows]


def query_all(sql: str, params: tuple = ()) -> List[Dict[str, Any]]:
    with _lock:
        cur = _conn.execute(sql, params)
        return _rows_to_dicts(cur.fetchall())


def query_one(sql: str, params: tuple = ()) -> Optional[Dict[str, Any]]:
    with _lock:
        cur = _conn.execute(sql, params)
        row = cur.fetchone()
        return dict(row) if row is not None else None


def execute(sql: str, params: tuple = ()) -> int:
    with _lock:
        cur = _conn.execute(sql, params)
        _conn.commit()
        return int(cur.lastrowid or 0)


def init_and_seed() -> None:
    with _lock:
        _conn.executescript(
            """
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
            """
        )

        try:
            _conn.execute("ALTER TABLE orders ADD COLUMN route_json TEXT NOT NULL DEFAULT '[]';")
        except sqlite3.OperationalError:
            pass

        user_count = _conn.execute("SELECT COUNT(*) as c FROM users").fetchone()["c"]
        if user_count == 0:
            cust_hash = bcrypt.hashpw(b"eats1234", bcrypt.gensalt(10)).decode("utf-8")
            merch_hash = bcrypt.hashpw(b"merchant1234", bcrypt.gensalt(10)).decode("utf-8")
            _conn.execute(
                """INSERT INTO users (name, email, password_hash, role, default_address, default_lat, default_lng, uber_cash_eur)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                ("Emma Meyer", "demo@ubereats.com", cust_hash, "customer", "Friedrichstraße 110, 10117 Berlin", 52.5234, 13.3879, 12.0),
            )
            _conn.execute(
                """INSERT INTO users (name, email, password_hash, role, default_address, default_lat, default_lng, uber_cash_eur)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                ("Restaurant Partner", "merchant@ubereats.com", merch_hash, "merchant", "Torstraße 94, 10119 Berlin", 52.5285, 13.4012, 0.0),
            )

        rest_count = _conn.execute("SELECT COUNT(*) as c FROM restaurants").fetchone()["c"]
        if rest_count < 18:
            seed_file = SERVER_DIR / "seed_data.json"
            all_restaurants = json.loads(seed_file.read_text(encoding="utf-8"))
            for r in all_restaurants:
                exists = _conn.execute("SELECT id FROM restaurants WHERE name = ?", (r["name"],)).fetchone()
                if exists:
                    continue
                cur = _conn.execute(
                    """INSERT INTO restaurants (name, cuisine, category, rating, review_count, delivery_time_min, delivery_fee, min_order, image_url, address, lat, lng, is_featured)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (
                        r["name"],
                        r["cuisine"],
                        r["category"],
                        r["rating"],
                        r["review_count"],
                        r["delivery_time_min"],
                        r["delivery_fee"],
                        r["min_order"],
                        r["image_url"],
                        r["address"],
                        r["lat"],
                        r["lng"],
                        r["is_featured"],
                    ),
                )
                rest_id = cur.lastrowid
                for item in r["items"]:
                    section, name, desc, price, img, pop, mods = item
                    _conn.execute(
                        """INSERT INTO menu_items (restaurant_id, section, name, description, price, image_url, is_popular, modifiers_json)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                        (rest_id, section, name, desc, price, img, pop, json.dumps(mods)),
                    )

            rev_count = _conn.execute("SELECT COUNT(*) as c FROM reviews").fetchone()["c"]
            if rev_count == 0:
                reviews = [
                    (1, "Lukas S.", 5, "Best smashed burger in Mitte! Arrived piping hot in 18 minutes."),
                    (1, "Hannah K.", 5, "Chili cheese fries are unbeatable."),
                    (2, "Marco R.", 5, "Authentic Neapolitan sourdough crust — tastes just like Naples."),
                    (3, "Yuki T.", 5, "Super fresh salmon and rich Tonkotsu broth."),
                    (4, "Elena M.", 5, "Crisp greens and generous avocado portion."),
                ]
                for rest_id, author, rating, comment in reviews:
                    _conn.execute(
                        "INSERT INTO reviews (restaurant_id, user_id, author_name, rating, comment) VALUES (?, 1, ?, ?, ?)",
                        (rest_id, author, rating, comment),
                    )
        _conn.commit()


init_and_seed()
