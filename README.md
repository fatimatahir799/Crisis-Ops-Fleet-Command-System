[![Review Assignment Due Date](https://classroom.github.com/assets/deadline-readme-button-22041afd0340ce965d47ae6ef1cefeee28c7c493a6346c4f15d667ab976d596c.svg)](https://classroom.github.com/a/qMg4I596)

# CRISIS OPS — Maritime Fleet Command System

Real-time maritime fleet tracking and command system for vessels operating in the Persian Gulf and Strait of Hormuz.

## Stack

- **Backend**: Node.js, Express, Socket.IO, better-sqlite3, Anthropic SDK
- **Frontend**: React + Vite, Tailwind CSS, Leaflet.js

## Quick Start

### Development

```bash
# Backend
cd backend
npm install
cp ../.env.example ../.env   # fill in your ANTHROPIC_API_KEY
npm run dev

# Frontend (separate terminal)
cd frontend
npm install
npm run dev
```

### Docker

```bash
cp .env.example .env   # fill in ANTHROPIC_API_KEY
docker-compose up --build
```

- Frontend: http://localhost:5173
- Backend:  http://localhost:3001

## Roles

| Role | Access |
|------|--------|
| Command Center | Full fleet view, issue directives to all ships |
| Captain Bridge | Single-ship view, receive and acknowledge directives |
