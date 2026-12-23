# <img src="./frontend/public/logo2.svg" alt="Scriptorium Logo" width="24"/> Scriptorium

Scriptorium is a shared code editor for solving competitive programming problems together. Open a room, share its link, write code at the same time, and run it right there. There are no accounts.

## ✨ Features

* **Real-time editing:** Simultaneous edits are merged, including edits made while briefly offline.
* **Run code in the room:** Java, Python, C++ and JavaScript, with standard input. Input and output are visible only to the person running.
* **Custom URLs:** Open `/any-name` to create that room, or to join it if it already exists.
* **Forks:** Fork copies a room to a new URL: `abc` becomes `abc_(1)`, then `abc_(2)`. Forks can be forked too (`abc_(1)_(1)`) and link back to their parent.
* **Temporary rooms:** A room is deleted 24 hours after its last edit, and its URL can then be used again.

## 🛠 Tech Stack

**Frontend**
* **React:** Core UI Framework
* **Monaco Editor:** Code editor interface
* **Yjs:** Real-time, conflict-free data synchronization (`pycrdt` on the server)

**Backend & Microservices**
* **Django:** Core backend framework
* **Django Channels & WebSockets:** Real-time communication layer
* **Redis:** State management and message broker
* **Celery:** Asynchronous task queuing
* **PostgreSQL:** Persistent database storage
* **Python Docker SDK:** Management of sandboxed execution environments

**Infrastructure**
* **Docker:** Containerization for both services and code sandboxing

## 🏗 Architecture Overview

The backend is split into two services:

1. **Collaboration Service:** Everything except running code: rooms, live editing, languages, forks and expiry. It uses Django Channels, stores each room's Yjs document in PostgreSQL, and broadcasts through Redis.
2. **Execution Service:** Only runs code. The API queues each run with Celery, and a worker runs it in a throwaway container with no network and with limits on memory, CPU, processes, time (15s to compile, 8s to run) and output (64 KB).

The browser talks only to the frontend, which proxies both services.

## 🚀 Getting Started

### Prerequisites
* Docker and Docker Compose

### Local Setup

1. **Clone the repository:**
   ```bash
   git clone https://github.com/harsh270405/Scriptorium.git
   cd Scriptorium
   ```

2. **Download the sandbox images** (optional, but otherwise the first run in each language is slow):
   ```bash
   docker pull eclipse-temurin:17-alpine
   docker pull python:3.11-alpine
   docker pull gcc:12
   docker pull node:18-alpine
   ```

3. **Build and run:**
   ```bash
   docker compose up --build
   ```
   Database migrations are applied automatically.

4. **Open** `http://localhost:5173`.

### Share through a tunnel

With the app running, build and serve a compressed version, which loads much faster over a tunnel than the development server:

```bash
docker compose exec frontend npm run share
```

Then open one tunnel to port 4173. For example, with [Pinggy](https://pinggy.io):

```bash
ssh -p 443 -R0:localhost:4173 free.pinggy.io
```

Run the share command again after changing frontend code.

For another tunnel provider, set `TUNNEL_HOST` to the hostname it gives you before starting the frontend.

While the tunnel is open, anyone with the link can use the app and run code in the sandbox on your computer. This is a development setup, so close the tunnel when you are done.

### Tests

```bash
docker compose exec collaboration python manage.py test
docker compose exec execution_worker python manage.py test
```
