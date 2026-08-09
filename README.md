# <img src="./frontend/public/logo2.svg" alt="Scriptorium Logo" width="24"/> Scriptorium

Scriptorium is a modern, real-time collaborative coding platform. Designed with a scalable microservices architecture, it provides developers with a seamless workspace to write, synchronize, and execute code together in secure, isolated environments.

## ✨ Features

* **Real-Time Collaboration:** Conflict-free, real-time code synchronization across multiple clients.
* **Integrated Workspace:** Powered by the Monaco Editor for a VS Code-like coding experience directly in the browser.
* **Sandboxed Execution:** Secure and isolated code execution using containerized environments.
* **Microservices Architecture:** Scalable backend cleanly divided into dedicated collaboration and execution services.
* **Modern UI:** Clean, responsive workspace interface.

## 🛠 Tech Stack

**Frontend**
* **React:** Core UI Framework
* **Monaco Editor:** Code editor interface
* **Yjs:** Real-time, conflict-free data synchronization
* **Tailwind CSS:** Styling and UI components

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

Scriptorium handles high-concurrency collaboration and secure code execution through two primary backend services:

1. **Collaboration Service:** Powered by Django Channels and Redis, this service manages WebSockets to facilitate real-time editing. It works in tandem with Yjs on the frontend to ensure all connected clients maintain a synchronized, conflict-free state.
2. **Execution Engine:** Utilizes Celery for asynchronous task queuing. When a user runs their code, the task is passed to the Python Docker SDK, which spins up a secure, isolated sandbox to execute the submission and return the output safely.

## 🚀 Getting Started

### Prerequisites
* Docker and Docker Compose
* Node.js and npm (for local frontend development)
* Python (for local backend development)

### Local Setup

1. **Clone the repository:**
   ```bash
   git clone
   cd scriptorium
   ```

<!-- 2. **Configure Environment Variables:**
   Create a `.env` file in the root directory and configure your PostgreSQL credentials, Redis URL, and Django secret keys. -->

2. **Build and Run with Docker Compose:**
   The simplest way to start Scriptorium is via Docker Compose, which will spin up the database, Redis broker, Django backend, Celery workers, and the React frontend simultaneously.
   ```bash
   docker-compose up --build
   ```

3. **Apply Migrations:**
   Once the containers are running, apply the database migrations:
   ```bash
   docker-compose exec backend python manage.py migrate
   ```

4. **Access the Workspace:**
   Open your browser and navigate to the frontend local server (typically `http://localhost:5173`) to access the Scriptorium workspace.

