# Connectify

Real-time messaging application for seamless communication.

---

## Features

- **Real-Time Messaging**: Instant message delivery powered by Socket.io.
- **Online Presence**: Live tracking of active/online users.
- **Authentication**: Secure user authentication and webhook sync via Clerk.
- **Media Sharing**: Image and video uploads handled with Multer and ImageKit.
- **Customization**: Light and dark modes, multiple themes, custom chat wallpapers, and optional keyboard sound effects.
- **Full-Stack Architecture**: Dedicated Express.js REST/WebSocket backend and React + Vite frontend, with Docker support.

---

## Tech Stack

### Frontend (`/frontend`)
- React & Vite
- Tailwind CSS & Hero UI
- Zustand (state management)
- Socket.io Client
- Clerk React SDK

### Backend (`/backend`)
- Node.js & Express.js
- MongoDB & Mongoose
- Socket.io
- Clerk Express SDK
- ImageKit & Multer

---

## Environment Variables

### Backend (`backend/.env`)

```env
PORT=3000
NODE_ENV=development
MONGO_URI=<your_mongodb_connection_string>
CLERK_PUBLISHABLE_KEY=<your_clerk_publishable_key>
CLERK_SECRET_KEY=<your_clerk_secret_key>
CLERK_WEBHOOK_SIGNING_SECRET=<your_clerk_webhook_signing_secret>
IMAGEKIT_PRIVATE_KEY=<your_imagekit_private_key>
FRONTEND_URL=http://localhost:5173
```

### Frontend (`frontend/.env`)

```env
VITE_CLERK_PUBLISHABLE_KEY=<your_clerk_publishable_key>
```

---

## Getting Started

1. **Install dependencies**

```bash
npm --prefix backend install
npm --prefix frontend install
```

2. **Configure environment variables**

Create `backend/.env` and `frontend/.env` using the variables listed above.

3. **Run in development**

```bash
npm --prefix backend run dev
npm --prefix frontend run dev
```

The frontend runs on `http://localhost:5173` and connects to the backend API at `http://localhost:3000`.
