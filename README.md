# KiezEats — Real-Time Food Delivery & Courier Dispatch Platform

A production-structured, full-stack food delivery & courier dispatch platform built with **React 19, TypeScript, Tailwind CSS, Leaflet (OpenStreetMap), Node.js, Express, WebSockets (`ws`), SQLite (`node:sqlite`), Docker, and Capacitor (Android)**.

## Key Engineering Highlights

- **Real-Time Order & Courier Tracking (`/ws`)**: WebSocket server broadcasts order creation and status transitions (`placed → preparing → picked_up → arriving → delivered`) to connected customer clients in real time, updating the Leaflet OpenStreetMap route and courier position without polling.
- **Role-Based Access Control & JWT Auth**: Separate `customer` and `merchant` roles with bcrypt password hashing and middleware-enforced authorization.
- **Merchant / Partner Operations**: Restaurant partners can manage live incoming orders, advance kitchen/delivery states, and toggle menu item availability (`In Stock` / `Sold Out`).
- **Checkout & Pricing Engine**: Supports customizable item modifiers, delivery & service fees, courier tips, and promo codes (`UBER10`, `EATS5`, `FREEDEL`).
- **Mobile-Ready + Android Capacitor**: Responsive mobile-first bottom navigation, PWA manifest, and Capacitor Android project under `client/android`.
- **Automated Testing & CI/CD**: Integration test suite using `node:test` + GitHub Actions CI + multi-stage `Dockerfile` and `docker-compose.yml`.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Leaflet (OpenStreetMap), Lucide Icons
- **Backend:** Node.js 24, Express 5, WebSockets (`ws`), `node:sqlite` (WAL mode), JWT, bcryptjs
- **Mobile:** Capacitor 7 (Android)
- **DevOps & QA:** Docker, Docker Compose, GitHub Actions CI, `node:test`

## Quick Start (Local)

```bash
# Install dependencies
npm --prefix server install
npm --prefix client install

# Run automated API tests
npm test

# Build frontend & backend
npm run build

# Start production server on http://localhost:3200
npm start
```

## Run with Docker

```bash
docker compose up --build
```

## Demo Credentials

- **Customer:** `demo@ubereats.com` / `eats1234`
- **Merchant Partner:** `merchant@ubereats.com` / `merchant1234`
- **Promo Codes:** `UBER10` (€10 off), `EATS5` (€5 off), `FREEDEL` (Free delivery)
