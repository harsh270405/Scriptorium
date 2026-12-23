# <img src="./frontend/public/logo2.svg" alt="Scriptorium Logo" width="24"/> Scriptorium

Scriptorium is a shared code editor for solving competitive programming problems together. Open a room, share its link, write code at the same time, and run it right there. There are no accounts.

## ✨ Features

* **Real-time editing:** Simultaneous edits are merged, including edits made while briefly offline. You see everyone's cursor and name, and undo only affects your own typing.
* **Run code in the room:** C++23, C17, Java 17, Python 3.11, JavaScript and TypeScript (Node 24), Go 1.26, Rust and C# (.NET 10). Each has a small starter program.
* **Test cases:** Save up to 10 sample inputs with their expected outputs, and check them all with one click or `Ctrl+Enter`. Only you see your tests and results.
* **Custom URLs:** Open `/any-name` to create that room, or to join it if it already exists.
* **Forks:** Fork copies a room to a new URL: `abc` becomes `abc/1`, then `abc/2`. Forks can be forked too (`abc/1/1`) and link back to their parent. Your tests are copied along.
* **Temporary rooms:** A room is deleted 24 hours after the last edit in it or any of its forks, and its URL can then be used again. The front page lists the rooms you opened recently.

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
2. **Execution Service:** Only runs code. The API queues each run with Celery, and a worker compiles it once and runs it on every input. This happens in a throwaway container with no network or root rights, and with limits on CPU, processes, memory (512 MB), time (15s to compile, 8s for each input) and output (64 KB for each input). Four runs go at a time, and one that waits longer than a minute is dropped.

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

2. **Build and run:**
   ```bash
   docker compose up --build
   ```
   Database migrations are applied automatically.

3. **Prepare the languages** (optional, but otherwise the first run in each language is slow). With the app running, this downloads and builds the sandboxes, which take about 6 GB of disk space:
   ```bash
   docker compose exec execution_worker python manage.py prepare_languages
   ```

4. **Open** `http://localhost:5173`.

### Share with friends using Pinggy

[Pinggy](https://pinggy.io) gives the app on your computer a temporary public link. It needs no account or installation, only the `ssh` command, which is included with Windows 10 and 11, macOS and most Linux systems.

1. **Start the app**, if it isn't running already:
   ```bash
   docker compose up -d
   ```

2. **Start the share version** and leave this terminal open. It loads much faster over a tunnel than the development server on port 5173, which is not safe to share and refuses tunnel addresses:
   ```bash
   docker compose exec frontend npm run share
   ```
   Wait until it shows port 4173, then check that `http://localhost:4173` opens.

3. **Open the tunnel** in a second terminal, and leave that open too:
   ```bash
   ssh -p 443 -R0:localhost:4173 free.pinggy.io
   ```
   * If it asks whether you want to continue connecting, type `yes`.
   * If it asks for a password, press Enter.

4. **Share the link.** Pinggy prints a public address. Open the `https://` one, create a room, and use **Copy link** to invite people.

5. **Stop sharing** by pressing `Ctrl+C` in the tunnel terminal.

**While the tunnel is open, anyone with the link can use the app and run code in the sandbox on your computer.** This is a development setup, so only share the link with people you trust.

**Good to know**
* Free tunnels close after 60 minutes. Run the `ssh` command again to get a new link. Rooms are kept, so the same room names still work at the new address.
* After changing frontend code, update the share version with this command, then reload the page. The tunnel can stay open:
  ```bash
  docker compose exec frontend npm run build
  ```

**If something goes wrong**
* **"Blocked request. This host is not allowed":** check that the tunnel uses port 4173. If it does, Pinggy gave you an address the app doesn't recognise. Create a file named `.env` next to `docker-compose.yml` containing the hostname, without `https://`:
  ```
  TUNNEL_HOST=your-address.example.com
  ```
  Then run `docker compose up -d frontend` and repeat step 2. This also works for other tunnel providers.
* **The link opens but shows an error from Pinggy:** check that step 2 is still running and that the tunnel uses port 4173.
* **Port 4173 is already in use:** the share version is already running, so skip step 2.

### Make changes

* **Frontend:** `http://localhost:5173` updates by itself.
* **Python:** restart the services to load your changes:
  ```bash
  docker compose restart collaboration execution_api execution_worker
  ```
* **Packages and Dockerfiles:** rebuild. Do this after pulling a new version too:
  ```bash
  docker compose up -d --build --renew-anon-volumes
  ```
* **Django's error pages:** they are off, because they show settings. To see them, put `DJANGO_DEBUG=1` in `.env` and run `docker compose up -d`. Remove it before sharing a link.
* **Logo:** replace `logo2.svg`, `favicon.ico` and `apple-touch-icon.png` in `frontend/public`, then raise the `v` number in `frontend/index.html` so browsers load the new tab icon.

### Tests

```bash
docker compose exec collaboration python manage.py test
docker compose exec execution_worker python manage.py test
docker compose exec frontend npm test
```

### Add a language

Add it to `execution/runner/languages.py`, `LANGUAGES` in `collaboration/editor/rooms.py`, and `frontend/src/languages.js`. Then add a starter program in `frontend/src/starters` and a test program in `execution/runner/tests.py`. If no ready-made Docker image fits, put a Dockerfile in `execution/sandbox`.
