# KiezEats — Real-Time Food Delivery & Courier Dispatch Platform

<p align="center">
  <img src="./docs/kiezeats-showcase.jpg" alt="KiezEats Web & Mobile Platform Showcase" width="100%" />
</p>

<p align="center">
  <a href="https://kiezeats.sparkhubs.ir"><strong>🌐 Live Demo (kiezeats.sparkhubs.ir)</strong></a> •
  <a href="https://github.com/armin96/KiezEats/actions"><strong>✅ CI Status</strong></a> •
  <a href="#quick-start-local"><strong>🚀 Quick Start</strong></a> •
  <a href="#demo-credentials"><strong>🔑 Demo Accounts</strong></a>
</p>

---

A production-structured, full-stack food delivery & courier dispatch platform built for Berlin neighborhoods with **Python (FastAPI), SQLite (WAL), React 19, TypeScript, Tailwind CSS, Framer Motion, Leaflet (OpenStreetMap), Docker, and Capacitor (Android)**.

## Key Engineering Highlights

- **Python FastAPI Backend (`server/app/`)**: Async REST API with Pydantic/FastAPI, Server-Sent Events (`/api/events`) for real-time order & courier dispatch updates, OSRM cycling route integration, and WAL-mode SQLite persistence.
- **Role-Based Access Control & JWT Auth**: Separate `customer` and `merchant` roles with `bcrypt` password hashing and `PyJWT` authorization dependencies.
- **Merchant / Partner Operations**: Restaurant partners can manage live incoming orders, advance kitchen/delivery states, and toggle menu item availability (`In Stock` / `Sold Out`).
- **Checkout, Delivery/Pickup & Reviews**: Server-side price calculation with customizable item modifiers, Delivery vs. Self-Pickup modes, promo codes (`KIEZ10`, `FREEDEL`, `EATS5`), and a persistent customer review & rating engine.
- **Mobile-Ready + Android Capacitor**: Responsive mobile-first bottom navigation, PWA manifest, and Capacitor Android project under `client/android`.
- **Automated Testing & CI/CD**: Integration test suite using `pytest` + FastAPI `TestClient`, GitHub Actions CI, and multi-stage `Dockerfile` + `docker-compose.yml`.

## Tech Stack

- **Backend:** Python 3.12, FastAPI, Uvicorn, SQLite3 (WAL mode), PyJWT, bcrypt, httpx
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Leaflet (OpenStreetMap), Lucide Icons
- **Mobile:** Capacitor 7 (Android)
- **DevOps & QA:** Docker, Docker Compose, GitHub Actions CI, `pytest`

## Quick Start (Local)

```bash
# Install backend & frontend dependencies
python3 -m venv server/.venv
server/.venv/bin/pip install -r server/requirements.txt
npm --prefix client install

# Run automated Python API tests
npm test

# Build frontend
npm run build

# Start production server on http://localhost:3200
npm start
```

## Run with Docker

```bash
docker compose up --build
```

## Demo Credentials

- **Live URL:** [https://kiezeats.sparkhubs.ir](https://kiezeats.sparkhubs.ir)
- **Customer:** `demo@ubereats.com` / `eats1234`
- **Merchant Partner:** `merchant@ubereats.com` / `merchant1234`
- **Promo Codes:** `KIEZ10` (€10 off), `EATS5` (€5 off), `FREEDEL` (Free delivery)
