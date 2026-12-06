import os
import tempfile

# Use an isolated temporary SQLite DB for tests
_tmp_dir = tempfile.mkdtemp(prefix="kiezeats_test_")
os.environ["DB_PATH"] = os.path.join(_tmp_dir, "ubereats_test.db")
os.environ["ENV"] = "test"

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)


def test_health_returns_ok():
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["service"] == "kiezeats"
    assert data["backend"] == "python-fastapi"


def test_restaurants_seeded_and_filtered():
    res_all = client.get("/api/restaurants")
    assert res_all.status_code == 200
    restaurants = res_all.json()["restaurants"]
    assert len(restaurants) >= 18

    res_pizza = client.get("/api/restaurants?category=Pizza")
    assert res_pizza.status_code == 200
    pizza_list = res_pizza.json()["restaurants"]
    assert len(pizza_list) >= 1
    assert all(r["category"] == "Pizza" for r in pizza_list)


def test_customer_login_checkout_promo_and_advance():
    login_res = client.post(
        "/api/auth/login",
        json={"email": "demo@ubereats.com", "password": "eats1234"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["token"]
    assert token

    # Customer forbidden from merchant overview
    merch_forbidden = client.get(
        "/api/merchant/overview",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert merch_forbidden.status_code == 403

    # Fetch restaurant 1 menu
    rest_res = client.get("/api/restaurants/1")
    assert rest_res.status_code == 200
    data = rest_res.json()
    assert len(data["menu"]) > 0

    # Place order with EATS5 promo
    order_res = client.post(
        "/api/orders",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "restaurantId": data["restaurant"]["id"],
            "items": [{"menuItemId": data["menu"][0]["id"], "quantity": 2, "selectedModifiers": []}],
            "deliveryAddress": "Alexanderplatz 1, Berlin",
            "tip": 2,
            "promoCode": "EATS5",
        },
    )
    assert order_res.status_code == 201
    order = order_res.json()["order"]
    assert order["status"] == "placed"
    assert order["discount"] == 5
    assert order["total"] > 0

    # Advance order status
    adv_res = client.post(
        f"/api/orders/{order['id']}/advance",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert adv_res.status_code == 200
    assert adv_res.json()["order"]["status"] == "preparing"


def test_merchant_login_and_overview():
    login_res = client.post(
        "/api/auth/login",
        json={"email": "merchant@ubereats.com", "password": "merchant1234"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["token"]

    overview = client.get(
        "/api/merchant/overview",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert overview.status_code == 200
    payload = overview.json()
    assert "orders" in payload
    assert "restaurants" in payload
    assert "stats" in payload
