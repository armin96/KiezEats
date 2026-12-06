import asyncio
import json
import os
import random
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

import bcrypt
import httpx
from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles

from .auth import require_auth, require_merchant, sign_token
from .db import execute, query_all, query_one

app = FastAPI(title="KiezEats API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"error": exc.detail})


sse_subscribers: Set[asyncio.Queue[str]] = set()
active_simulations: Set[int] = set()

BERLIN_ADDRESS_COORDS: Dict[str, Tuple[float, float]] = {
    "Hausotterplatz 4, 13409 Berlin": (52.56964, 13.37499),
    "Friedrichstraße 110, 10117 Berlin": (52.5234, 13.3879),
    "Oranienstraße 42, 10969 Berlin": (52.5015, 13.4184),
    "Kastanienallee 41, 10435 Berlin": (52.5369, 13.4105),
}

PROMO_CODES: Dict[str, Dict[str, Any]] = {
    "KIEZ10": {"type": "amount", "value": 10},
    "UBER10": {"type": "amount", "value": 10},
    "EATS5": {"type": "amount", "value": 5},
    "FREEDEL": {"type": "free_delivery", "value": 0},
}

STATUS_FLOW = ["placed", "preparing", "picked_up", "arriving", "delivered"]


def broadcast_event(event: str, payload: Any) -> None:
    msg = f"data: {json.dumps({'event': event, 'payload': payload})}\n\n"
    for q in list(sse_subscribers):
        try:
            q.put_nowait(msg)
        except asyncio.QueueFull:
            sse_subscribers.discard(q)


def get_safe_user(user_id: int) -> Optional[Dict[str, Any]]:
    return query_one(
        """SELECT id, name, email, role, default_address, default_lat, default_lng,
                  payment_method, uber_cash_eur, created_at
           FROM users WHERE id = ?""",
        (user_id,),
    )


def enrich_order(order: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not order:
        return None
    items = query_all("SELECT * FROM order_items WHERE order_id = ?", (order["id"],))
    restaurant = query_one(
        "SELECT id, name, image_url, address, lat, lng, delivery_time_min FROM restaurants WHERE id = ?",
        (order["restaurant_id"],),
    )
    return {**order, "items": items, "restaurant": restaurant}


async def fetch_street_route(from_lat: float, from_lng: float, to_lat: float, to_lng: float) -> List[List[float]]:
    if os.environ.get("ENV") != "test" and not os.environ.get("PYTEST_CURRENT_TEST"):
        try:
            url = (
                f"https://router.project-osrm.org/route/v1/cycling/"
                f"{from_lng},{from_lat};{to_lng},{to_lat}?overview=full&geometries=geojson"
            )
            async with httpx.AsyncClient(timeout=3.0) as client:
                res = await client.get(url)
                if res.status_code == 200:
                    data = res.json()
                    coords = (data.get("routes") or [{}])[0].get("geometry", {}).get("coordinates")
                    if coords and len(coords) >= 2:
                        return [[lat, lng] for lng, lat in coords]
        except Exception:
            pass

    mid_lat = (from_lat + to_lat) / 2
    mid_lng = (from_lng + to_lng) / 2
    return [
        [from_lat, from_lng],
        [mid_lat, from_lng],
        [mid_lat, mid_lng],
        [to_lat, mid_lng],
        [to_lat, to_lng],
    ]


@app.get("/api/health")
async def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "service": "kiezeats",
        "backend": "python-fastapi",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/events")
async def events(request: Request) -> StreamingResponse:
    queue: asyncio.Queue[str] = asyncio.Queue(maxsize=100)
    sse_subscribers.add(queue)

    async def event_stream():
        try:
            yield f"data: {json.dumps({'event': 'connected'})}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=25.0)
                    yield msg
                except asyncio.TimeoutError:
                    yield ": ping\n\n"
        finally:
            sse_subscribers.discard(queue)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


# ==========================================
# AUTH
# ==========================================
@app.post("/api/auth/register", status_code=201)
async def register(request: Request) -> Dict[str, Any]:
    body = await request.json()
    name = body.get("name")
    email = body.get("email")
    password = body.get("password")
    address = body.get("address")

    if not name or not email or not password:
        raise HTTPException(status_code=400, detail="Name, email, and password are required")

    normalized = str(email).strip().lower()
    if query_one("SELECT id FROM users WHERE email = ?", (normalized,)):
        raise HTTPException(status_code=409, detail="Account already exists")

    pw_hash = bcrypt.hashpw(str(password).encode("utf-8"), bcrypt.gensalt(10)).decode("utf-8")
    user_id = execute(
        """INSERT INTO users (name, email, password_hash, role, default_address, uber_cash_eur)
           VALUES (?, ?, ?, 'customer', ?, 10.0)""",
        (
            str(name).strip(),
            normalized,
            pw_hash,
            str(address).strip() if address else "Friedrichstraße 110, 10117 Berlin",
        ),
    )
    token = sign_token(user_id, normalized, "customer")
    return {"token": token, "user": get_safe_user(user_id)}


@app.post("/api/auth/login")
async def login(request: Request) -> Dict[str, Any]:
    body = await request.json()
    email = body.get("email")
    password = body.get("password")

    if not email or not password:
        raise HTTPException(status_code=400, detail="Email and password are required")

    normalized = str(email).strip().lower()
    row = query_one("SELECT * FROM users WHERE email = ?", (normalized,))
    if not row or not bcrypt.checkpw(str(password).encode("utf-8"), row["password_hash"].encode("utf-8")):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    token = sign_token(row["id"], row["email"], row["role"])
    return {"token": token, "user": get_safe_user(row["id"])}


@app.get("/api/auth/me")
async def me(user: Dict[str, Any] = Depends(require_auth)) -> Dict[str, Any]:
    return {"user": get_safe_user(user["userId"])}


# ==========================================
# RESTAURANTS & MENUS
# ==========================================
@app.get("/api/restaurants")
async def list_restaurants(
    category: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    sort: Optional[str] = Query(default=None),
) -> Dict[str, Any]:
    sql = "SELECT * FROM restaurants WHERE is_open = 1"
    params: List[Any] = []

    if category and category != "All":
        sql += " AND category = ?"
        params.append(category)
    if q:
        sql += " AND (LOWER(name) LIKE ? OR LOWER(cuisine) LIKE ? OR LOWER(category) LIKE ?)"
        like = f"%{q.strip().lower()}%"
        params.extend([like, like, like])

    if sort == "rating":
        sql += " ORDER BY rating DESC"
    elif sort == "fastest":
        sql += " ORDER BY delivery_time_min ASC"
    elif sort == "fee":
        sql += " ORDER BY delivery_fee ASC"
    else:
        sql += " ORDER BY is_featured DESC, rating DESC"

    return {"restaurants": query_all(sql, tuple(params))}


@app.get("/api/restaurants/{rest_id}")
async def get_restaurant(rest_id: int) -> Dict[str, Any]:
    restaurant = query_one("SELECT * FROM restaurants WHERE id = ?", (rest_id,))
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    menu = query_all("SELECT * FROM menu_items WHERE restaurant_id = ? ORDER BY is_popular DESC, id ASC", (rest_id,))
    reviews = query_all("SELECT * FROM reviews WHERE restaurant_id = ? ORDER BY id DESC LIMIT 20", (rest_id,))
    return {"restaurant": restaurant, "menu": menu, "reviews": reviews}


@app.post("/api/restaurants/{rest_id}/reviews", status_code=201)
async def add_review(
    rest_id: int,
    request: Request,
    user: Dict[str, Any] = Depends(require_auth),
) -> Dict[str, Any]:
    body = await request.json()
    comment = body.get("comment")
    if not comment or not str(comment).strip():
        raise HTTPException(status_code=400, detail="Review comment is required")

    num_rating = min(5, max(1, int(body.get("rating") or 5)))
    u = query_one("SELECT name FROM users WHERE id = ?", (user["userId"],))
    execute(
        "INSERT INTO reviews (restaurant_id, user_id, author_name, rating, comment) VALUES (?, ?, ?, ?, ?)",
        (rest_id, user["userId"], (u or {}).get("name") or "Customer", num_rating, str(comment).strip()),
    )

    agg = query_one("SELECT AVG(rating) as avg_rating, COUNT(*) as cnt FROM reviews WHERE restaurant_id = ?", (rest_id,))
    avg_val = round(float((agg or {}).get("avg_rating") or 4.8), 1)
    execute("UPDATE restaurants SET rating = ?, review_count = review_count + 1 WHERE id = ?", (avg_val, rest_id))

    restaurant = query_one("SELECT * FROM restaurants WHERE id = ?", (rest_id,))
    reviews = query_all("SELECT * FROM reviews WHERE restaurant_id = ? ORDER BY id DESC LIMIT 20", (rest_id,))
    return {"restaurant": restaurant, "reviews": reviews}


# ==========================================
# FAVORITES
# ==========================================
@app.get("/api/favorites")
async def get_favorites(user: Dict[str, Any] = Depends(require_auth)) -> Dict[str, Any]:
    rows = query_all("SELECT restaurant_id FROM favorites WHERE user_id = ?", (user["userId"],))
    return {"favoriteIds": [r["restaurant_id"] for r in rows]}


@app.post("/api/favorites/{rest_id}/toggle")
async def toggle_favorite(rest_id: int, user: Dict[str, Any] = Depends(require_auth)) -> Dict[str, bool]:
    existing = query_one(
        "SELECT 1 FROM favorites WHERE user_id = ? AND restaurant_id = ?",
        (user["userId"], rest_id),
    )
    if existing:
        execute("DELETE FROM favorites WHERE user_id = ? AND restaurant_id = ?", (user["userId"], rest_id))
        return {"favorited": False}
    execute("INSERT INTO favorites (user_id, restaurant_id) VALUES (?, ?)", (user["userId"], rest_id))
    return {"favorited": True}


# ==========================================
# ORDERS & LIVE TRACKING
# ==========================================
@app.get("/api/orders")
async def list_orders(user: Dict[str, Any] = Depends(require_auth)) -> Dict[str, Any]:
    rows = query_all("SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 20", (user["userId"],))
    return {"orders": [enrich_order(o) for o in rows]}


@app.get("/api/orders/{order_id}")
async def get_order(order_id: int, user: Dict[str, Any] = Depends(require_auth)) -> Dict[str, Any]:
    order = query_one("SELECT * FROM orders WHERE id = ? AND user_id = ?", (order_id, user["userId"]))
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    return {"order": enrich_order(order)}


@app.post("/api/orders", status_code=201)
async def create_order(request: Request, user: Dict[str, Any] = Depends(require_auth)) -> Dict[str, Any]:
    user_id = user["userId"]
    body = await request.json()
    restaurant_id = body.get("restaurantId")
    items = body.get("items")
    delivery_address = body.get("deliveryAddress")
    tip = body.get("tip")
    promo_code = body.get("promoCode")
    notes = body.get("notes")
    dining_mode = body.get("diningMode")

    if not restaurant_id or not isinstance(items, list) or len(items) == 0:
        raise HTTPException(status_code=400, detail="Restaurant and at least one menu item are required")

    restaurant = query_one("SELECT * FROM restaurants WHERE id = ?", (int(restaurant_id),))
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found")

    db_user = query_one("SELECT * FROM users WHERE id = ?", (user_id,))

    subtotal = 0.0
    prepared_items: List[Dict[str, Any]] = []
    for cart_item in items:
        db_item = query_one(
            "SELECT * FROM menu_items WHERE id = ? AND restaurant_id = ?",
            (int(cart_item["menuItemId"]), restaurant["id"]),
        )
        if not db_item or not db_item["is_available"]:
            raise HTTPException(status_code=400, detail="Item is unavailable")

        qty = max(1, int(cart_item.get("quantity") or 1))
        modifiers = cart_item.get("selectedModifiers") if isinstance(cart_item.get("selectedModifiers"), list) else []
        mod_sum = sum(float(m.get("price") or 0) for m in modifiers)
        unit_price = round(float(db_item["price"]) + mod_sum, 2)
        line_total = round(unit_price * qty, 2)
        subtotal += line_total
        prepared_items.append(
            {
                "menu_item_id": db_item["id"],
                "name": db_item["name"],
                "unit_price": unit_price,
                "quantity": qty,
                "modifiers_json": json.dumps(modifiers),
                "line_total": line_total,
            }
        )

    subtotal = round(subtotal, 2)
    delivery_fee = 0.0 if dining_mode == "pickup" else float(restaurant["delivery_fee"])
    service_fee = round(min(2.99, max(0.99, subtotal * 0.08)), 2)
    tip_amount = max(0.0, float(tip or 0))
    discount = 0.0
    normalized_promo = str(promo_code).strip().upper() if promo_code else None

    if normalized_promo and normalized_promo in PROMO_CODES:
        promo = PROMO_CODES[normalized_promo]
        if promo["type"] == "free_delivery":
            discount = delivery_fee
            delivery_fee = 0.0
        else:
            discount = min(subtotal, float(promo["value"]))

    total = round(max(0.0, subtotal + delivery_fee + service_fee + tip_amount - discount), 2)
    courier_name = random.choice(["Lukas M.", "Sofia K.", "Jonas B.", "Mia W."])

    resolved_address = str(delivery_address).strip() if delivery_address else db_user["default_address"]
    dest_lat, dest_lng = BERLIN_ADDRESS_COORDS.get(
        resolved_address, (db_user["default_lat"], db_user["default_lng"])
    )
    street_route = await fetch_street_route(restaurant["lat"], restaurant["lng"], dest_lat, dest_lng)

    order_id = execute(
        """INSERT INTO orders (
             user_id, restaurant_id, status, delivery_address, delivery_lat, delivery_lng,
             courier_name, courier_lat, courier_lng, subtotal, delivery_fee, service_fee,
             tip, discount, total, promo_code, notes, route_json
           )
           VALUES (?, ?, 'placed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            user_id,
            restaurant["id"],
            resolved_address,
            dest_lat,
            dest_lng,
            courier_name,
            restaurant["lat"],
            restaurant["lng"],
            subtotal,
            delivery_fee,
            service_fee,
            tip_amount,
            discount,
            total,
            normalized_promo,
            str(notes).strip() if notes else "",
            json.dumps(street_route),
        ),
    )

    for pi in prepared_items:
        execute(
            """INSERT INTO order_items (order_id, menu_item_id, name, unit_price, quantity, selected_modifiers_json, line_total)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (
                order_id,
                pi["menu_item_id"],
                pi["name"],
                pi["unit_price"],
                pi["quantity"],
                pi["modifiers_json"],
                pi["line_total"],
            ),
        )

    created = query_one("SELECT * FROM orders WHERE id = ?", (order_id,))
    enriched = enrich_order(created)
    broadcast_event("order:created", enriched)
    return {"order": enriched}


@app.post("/api/orders/{order_id}/advance")
async def advance_order(order_id: int, user: Dict[str, Any] = Depends(require_auth)) -> Dict[str, Any]:
    order = query_one("SELECT * FROM orders WHERE id = ?", (order_id,))
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order["user_id"] != user["userId"] and user.get("role") != "merchant":
        raise HTTPException(status_code=403, detail="Forbidden")

    if order["status"] not in STATUS_FLOW:
        return {"order": enrich_order(order)}

    idx = STATUS_FLOW.index(order["status"])
    if idx >= len(STATUS_FLOW) - 1:
        return {"order": enrich_order(order)}

    next_status = STATUS_FLOW[idx + 1]
    next_lat = order["courier_lat"]
    next_lng = order["courier_lng"]

    try:
        route_points = json.loads(order.get("route_json") or "[]")
    except Exception:
        route_points = []

    if next_status == "picked_up":
        if len(route_points) >= 3:
            next_lat, next_lng = route_points[int(len(route_points) * 0.35)]
        else:
            next_lat = order["courier_lat"] + (order["delivery_lat"] - order["courier_lat"]) * 0.35
            next_lng = order["courier_lng"] + (order["delivery_lng"] - order["courier_lng"]) * 0.35
    elif next_status == "arriving":
        if len(route_points) >= 3:
            next_lat, next_lng = route_points[int(len(route_points) * 0.78)]
        else:
            next_lat = order["courier_lat"] + (order["delivery_lat"] - order["courier_lat"]) * 0.75
            next_lng = order["courier_lng"] + (order["delivery_lng"] - order["courier_lng"]) * 0.75
    elif next_status == "delivered":
        next_lat = order["delivery_lat"]
        next_lng = order["delivery_lng"]

    execute(
        "UPDATE orders SET status = ?, courier_lat = ?, courier_lng = ?, updated_at = datetime('now') WHERE id = ?",
        (next_status, next_lat, next_lng, order_id),
    )

    updated = query_one("SELECT * FROM orders WHERE id = ?", (order_id,))
    enriched = enrich_order(updated)
    broadcast_event("order:updated", enriched)
    return {"order": enriched}


async def _run_auto_dispatch(order_id: int, route_points: List[List[float]]) -> None:
    total_steps = 14
    try:
        for step in range(1, total_steps + 1):
            await asyncio.sleep(1.4)
            current = query_one("SELECT * FROM orders WHERE id = ?", (order_id,))
            if not current or current["status"] == "delivered":
                break

            next_status = current["status"]
            next_lat = current["courier_lat"]
            next_lng = current["courier_lng"]

            if step == 1:
                next_status = "preparing"
            elif 2 <= step < total_steps:
                next_status = "arriving" if step >= total_steps - 3 else "picked_up"
                progress = (step - 1) / (total_steps - 1)
                route_idx = min(len(route_points) - 1, int(progress * (len(route_points) - 1)))
                next_lat, next_lng = route_points[route_idx]
            elif step == total_steps:
                next_status = "delivered"
                next_lat = current["delivery_lat"]
                next_lng = current["delivery_lng"]

            execute(
                "UPDATE orders SET status = ?, courier_lat = ?, courier_lng = ?, updated_at = datetime('now') WHERE id = ?",
                (next_status, next_lat, next_lng, order_id),
            )
            updated = query_one("SELECT * FROM orders WHERE id = ?", (order_id,))
            broadcast_event("order:updated", enrich_order(updated))
            if next_status == "delivered":
                break
    finally:
        active_simulations.discard(order_id)


@app.post("/api/orders/{order_id}/auto-dispatch")
async def auto_dispatch(order_id: int, user: Dict[str, Any] = Depends(require_auth)) -> Dict[str, Any]:
    order = query_one("SELECT * FROM orders WHERE id = ? AND user_id = ?", (order_id, user["userId"]))
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if order["status"] == "delivered" or order_id in active_simulations:
        return {"started": False, "order": enrich_order(order)}

    active_simulations.add(order_id)
    restaurant = query_one("SELECT lat, lng FROM restaurants WHERE id = ?", (order["restaurant_id"],))

    try:
        route_points = json.loads(order.get("route_json") or "[]")
    except Exception:
        route_points = []
    if len(route_points) < 2 and restaurant:
        route_points = [
            [restaurant["lat"], restaurant["lng"]],
            [order["delivery_lat"], order["delivery_lng"]],
        ]

    asyncio.create_task(_run_auto_dispatch(order_id, route_points))
    return {"started": True}


# ==========================================
# MERCHANT / PARTNER OPS
# ==========================================
@app.get("/api/merchant/overview")
async def merchant_overview(_user: Dict[str, Any] = Depends(require_merchant)) -> Dict[str, Any]:
    orders = query_all("SELECT * FROM orders ORDER BY id DESC LIMIT 30")
    restaurants = query_all("SELECT * FROM restaurants ORDER BY id ASC")
    menu_items = query_all(
        """SELECT m.*, r.name as restaurant_name
           FROM menu_items m JOIN restaurants r ON r.id = m.restaurant_id
           ORDER BY r.id ASC, m.id ASC"""
    )
    stats = query_one(
        """SELECT
             COUNT(*) as total_orders,
             COALESCE(SUM(total), 0) as gross_revenue,
             SUM(CASE WHEN status NOT IN ('delivered', 'cancelled') THEN 1 ELSE 0 END) as active_orders
           FROM orders"""
    )
    return {
        "orders": [enrich_order(o) for o in orders],
        "restaurants": restaurants,
        "menuItems": menu_items,
        "stats": stats,
    }


@app.post("/api/merchant/restaurants/{rest_id}/toggle")
async def toggle_restaurant(rest_id: int, _user: Dict[str, Any] = Depends(require_merchant)) -> Dict[str, bool]:
    rest = query_one("SELECT is_open FROM restaurants WHERE id = ?", (rest_id,))
    if not rest:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    next_val = 0 if rest["is_open"] else 1
    execute("UPDATE restaurants SET is_open = ? WHERE id = ?", (next_val, rest_id))
    return {"is_open": bool(next_val)}


@app.post("/api/merchant/restaurants", status_code=201)
async def create_restaurant(request: Request, _user: Dict[str, Any] = Depends(require_merchant)) -> Dict[str, Any]:
    body = await request.json()
    name = body.get("name")
    cuisine = body.get("cuisine")
    category = body.get("category")
    if not name or not cuisine or not category:
        raise HTTPException(status_code=400, detail="Name, cuisine, and category are required")

    rest_id = execute(
        """INSERT INTO restaurants (name, cuisine, category, rating, review_count, delivery_time_min, delivery_fee, min_order, image_url, address, lat, lng, is_featured, is_open)
           VALUES (?, ?, ?, 4.8, 1, ?, ?, 10, ?, ?, 52.52, 13.405, 0, 1)""",
        (
            str(name).strip(),
            str(cuisine).strip(),
            str(category).strip(),
            int(body.get("delivery_time_min") or 25),
            float(body.get("delivery_fee") or 1.49),
            body.get("image_url")
            or "https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=900&q=80",
            body.get("address") or "Berlin Mitte",
        ),
    )
    created = query_one("SELECT * FROM restaurants WHERE id = ?", (rest_id,))
    return {"restaurant": created}


@app.post("/api/merchant/menu", status_code=201)
async def create_menu_item(request: Request, _user: Dict[str, Any] = Depends(require_merchant)) -> Dict[str, Any]:
    body = await request.json()
    restaurant_id = body.get("restaurantId")
    name = body.get("name")
    price = body.get("price")
    if not restaurant_id or not name or not price:
        raise HTTPException(status_code=400, detail="Restaurant, dish name, and price are required")

    item_id = execute(
        """INSERT INTO menu_items (restaurant_id, section, name, description, price, image_url, is_popular, is_available, modifiers_json)
           VALUES (?, ?, ?, ?, ?, ?, 0, 1, '[]')""",
        (
            int(restaurant_id),
            body.get("section") or "Mains",
            str(name).strip(),
            body.get("description") or "Freshly prepared in Berlin",
            float(price),
            body.get("image_url")
            or "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=500&q=80",
        ),
    )
    created = query_one(
        "SELECT m.*, r.name as restaurant_name FROM menu_items m JOIN restaurants r ON r.id = m.restaurant_id WHERE m.id = ?",
        (item_id,),
    )
    return {"item": created}


@app.post("/api/merchant/menu/{item_id}/toggle")
async def toggle_menu_item(item_id: int, _user: Dict[str, Any] = Depends(require_merchant)) -> Dict[str, bool]:
    item = query_one("SELECT is_available FROM menu_items WHERE id = ?", (item_id,))
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    next_val = 0 if item["is_available"] else 1
    execute("UPDATE menu_items SET is_available = ? WHERE id = ?", (next_val, item_id))
    return {"is_available": bool(next_val)}


@app.patch("/api/merchant/menu/{item_id}")
async def update_menu_item(
    item_id: int,
    request: Request,
    _user: Dict[str, Any] = Depends(require_merchant),
) -> Dict[str, Any]:
    body = await request.json()
    existing = query_one("SELECT id FROM menu_items WHERE id = ?", (item_id,))
    if not existing:
        raise HTTPException(status_code=404, detail="Item not found")

    price = body.get("price")
    name = body.get("name")
    if isinstance(price, (int, float)) and price > 0:
        execute("UPDATE menu_items SET price = ? WHERE id = ?", (round(float(price), 2), item_id))
    if isinstance(name, str) and name.strip():
        execute("UPDATE menu_items SET name = ? WHERE id = ?", (name.strip(), item_id))

    updated = query_one(
        "SELECT m.*, r.name as restaurant_name FROM menu_items m JOIN restaurants r ON r.id = m.restaurant_id WHERE m.id = ?",
        (item_id,),
    )
    return {"item": updated}


@app.delete("/api/merchant/menu/{item_id}")
async def delete_menu_item(item_id: int, _user: Dict[str, Any] = Depends(require_merchant)) -> Dict[str, bool]:
    execute("DELETE FROM menu_items WHERE id = ?", (item_id,))
    return {"ok": True}


# ==========================================
# SERVE BUILT REACT APP
# ==========================================
CLIENT_DIST = Path(__file__).resolve().parent.parent.parent / "client" / "dist"
if CLIENT_DIST.exists():
    assets_dir = CLIENT_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str) -> Response:
        if full_path.startswith("assets/"):
            return Response(status_code=404)
        candidate = CLIENT_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(
            CLIENT_DIST / "index.html",
            headers={"Cache-Control": "no-store, no-cache, must-revalidate"},
        )
