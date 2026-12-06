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

A production-structured, full-stack food delivery & courier dispatch platform built for Berlin neighborhoods with **React 19, TypeScript, Tailwind CSS, Framer Motion, Leaflet (OpenStreetMap), Node.js, Express, WebSockets (`ws`), SQLite (`node:sqlite`), Docker, and Capacitor (Android)**.

## Key Engineering Highlights

- **Real-Time Order & Courier Tracking (`/ws`)**: WebSocket server broadcasts order creation and live courier movement (`placed → preparing → picked_up → arriving → delivered`) to connected customer clients in real time, updating the OpenStreetMap route and courier marker smoothly without polling.
- **Role-Based Access Control & JWT Auth**: Separate `customer` and `merchant` roles with bcrypt password hashing and middleware-enforced authorization.
- **Merchant / Partner Operations**: Restaurant partners can manage live incoming orders, advance kitchen/delivery states, and toggle menu item availability (`In Stock` / `Sold Out`).
- **Checkout, Delivery/Pickup & Reviews**: Server-side price calculation with customizable item modifiers, Delivery vs. Self-Pickup modes, promo codes (`KIEZ10`, `FREEDEL`, `EATS5`), and a persistent customer review & rating engine.
- **Mobile-Ready + Android Capacitor**: Responsive mobile-first bottom navigation, PWA manifest, and Capacitor Android project under `client/android`.
- **Automated Testing & CI/CD**: Integration test suite using `node:test` + GitHub Actions CI + multi-stage `Dockerfile` and `docker-compose.yml`.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Leaflet (OpenStreetMap), Lucide Icons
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

- **Live URL:** [https://kiezeats.sparkhubs.ir](https://kiezeats.sparkhubs.ir)
- **Customer:** `demo@ubereats.com` / `eats1234`
- **Merchant Partner:** `merchant@ubereats.com` / `merchant1234`
- **Promo Codes:** `KIEZ10` (€10 off), `EATS5` (€5 off), `FREEDEL` (Free delivery)
