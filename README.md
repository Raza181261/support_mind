# SupportMind

> An AI-powered, multi-tenant customer support platform. Visitors chat, an assistant answers from each company's own documents, and a human agent takes over (with a ready-made ticket) whenever the assistant is not sure.

<!-- Replace YOUR_GITHUB_USER/YOUR_REPO with your repository to activate the build badge -->
[![CI](https://github.com/YOUR_GITHUB_USER/YOUR_REPO/actions/workflows/ci.yml/badge.svg)](https://github.com/YOUR_GITHUB_USER/YOUR_REPO/actions/workflows/ci.yml)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-App_Router-000000?logo=next.js&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16_+_pgvector-4169E1?logo=postgresql&logoColor=white)
![Kafka](https://img.shields.io/badge/Kafka-event_streaming-231F20?logo=apachekafka&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
![Kubernetes](https://img.shields.io/badge/Kubernetes-Argo_CD-326CE5?logo=kubernetes&logoColor=white)

---

## Table of contents

1. [Overview](#overview)
2. [Features](#features)
3. [Architecture](#architecture)
4. [Tech stack](#tech-stack)
5. [Project structure](#project-structure)
6. [Getting started](#getting-started)
   - [Prerequisites](#prerequisites)
   - [Option A: Docker Compose (fastest)](#option-a-docker-compose-fastest)
   - [Option B: Local development](#option-b-local-development)
   - [Option C: Kubernetes with Argo CD](#option-c-kubernetes-with-argo-cd)
7. [Configuration](#configuration)
8. [Using the product](#using-the-product)
9. [How the AI assistant decides](#how-the-ai-assistant-decides)
10. [Integrations](#integrations)
11. [API reference](#api-reference)
12. [Real-time events](#real-time-events)
13. [Data model](#data-model)
14. [Background processing](#background-processing)
15. [Testing](#testing)
16. [CI/CD and deployment](#cicd-and-deployment)
17. [Security](#security)
18. [Troubleshooting](#troubleshooting)
19. [Known limitations and roadmap](#known-limitations-and-roadmap)
20. [License](#license)

---

## Overview

Support teams answer the same questions all day: "What is your refund policy?", "How do I reset my password?". Customers wait in a queue for simple answers, and agents burn out on repetition.

**SupportMind** lets every company (a *tenant*) upload its own documentation. A chat page, shareable as a link or embedded in a website, then lets visitors ask questions. An AI assistant answers **only from that company's documents** and names its sources. If it cannot answer with confidence, or the customer asks for a person, the conversation is **escalated**: a ticket with an AI-written summary is created, agents see it live in their inbox, and an alert can be sent to Slack (or any webhook) through n8n.

### How it works

1. A company signs up (email and password, or Google) and becomes a tenant with its own isolated data.
2. An admin uploads documents (TXT, MD, PDF, DOCX). A background pipeline extracts the text, splits it into passages, turns each passage into an embedding, and stores it in PostgreSQL with pgvector.
3. The admin shares the chat link. Visitors chat anonymously, with no account.
4. Every customer message goes through Kafka to an AI worker. The worker finds the most relevant passages of that company's documents, asks the language model once, validates the answer, and applies explicit rules.
5. The customer receives either an answer with sources, or a polite hand-over while a ticket is created.
6. Agents work in a live inbox and a tickets page. n8n sends alerts and a daily summary.

---

## Features

**For customers (visitors)**
- Chat from a plain link or an `<iframe>`, with no sign-up
- Live replies, typing indicators, and an "assistant is replying" indicator
- AI answers that show their **sources**
- Automatic hand-over to a human when the AI is unsure, or when asked for a person

**For agents**
- Live inbox: new conversations and messages appear without refreshing, with unread counts
- Take over a conversation, reply, and close it
- **Tickets** page: status and priority, the reason for the escalation, the AI's summary, and a link to the conversation
- Read-only access to the knowledge base, plus a search box to see what the AI would find

**For admins**
- Upload, re-index, and delete documents, and watch each one go from *Waiting* to *Ready* (or see why it failed)
- **AI assistant settings**: switch it on or off, and tune how sure it must be before it answers
- Manage the team (agents and admins) and read the chat link and embed code
- Account page: connect or disconnect Google sign-in

**Platform**
- Strict multi-tenant isolation: one company can never see another's data
- Email and password login with short-lived access tokens and rotating refresh tokens, plus **Google login** (OAuth 2.0 Authorization Code flow with PKCE)
- Event-driven backend (Kafka) with a separate worker process that scales independently
- n8n automation: ticket alerts and a daily summary, with retries and a dead-letter topic
- One-command local stack (Docker Compose), Kubernetes manifests, CI/CD to Docker Hub, and automatic GitOps deploys with Argo CD

---

## Architecture

```mermaid
flowchart LR
  V["Visitor chat page"] -->|"HTTP and WebSocket"| P["Nginx or Traefik"]
  A["Agent dashboard"] --> P
  P -->|"/"| W["web: Next.js"]
  P -->|"/api, /socket.io"| API["api: Express and Socket.io"]
  API --> PG[("PostgreSQL and pgvector")]
  API --> R[("Redis")]
  API -->|"customer message"| K[["Kafka"]]
  K --> WK["worker: ingestion, AI, automation"]
  WK --> PG
  WK -->|"emit to browsers through Redis"| R
  WK -->|"LLM and embeddings"| OR["OpenRouter"]
  WK -->|"alerts and daily summary"| N8["n8n"]
```

### Components

| Component | Responsibility |
|---|---|
| **web** | Next.js frontend: dashboard, tickets, knowledge base, settings, and the visitor chat page |
| **api** | Express REST API and Socket.io server. Holds all browser connections. Can run as several copies. |
| **worker** | Kafka consumers: document ingestion, the AI assistant, n8n notifications, and the daily summary. Runs in its own process. |
| **PostgreSQL + pgvector** | Relational data and the embedding vectors |
| **Redis** | Rate limiting, OAuth state, de-duplication, and the Socket.io adapter that connects several API copies |
| **Kafka** | Decouples chat from AI work, document processing, and notifications |
| **n8n** | Turns ticket events into Slack (or any webhook) messages and builds the daily summary |
| **Nginx / Traefik** | Reverse proxy: routes `/api` and `/socket.io` to the API and everything else to the website, and upgrades WebSockets |

### The path of one customer message

```
visitor sends a message
  → API saves it, announces "message.created", and pushes it live to the agents
  → a bridge publishes it to Kafka (topic message.created)
  → AI worker: retrieve passages (tenant-scoped) → one model call → decision rules
  → answer with sources saved as an AI message   OR   ticket + hand-over message + conversation "escalated"
  → the worker announces the result; it reaches browsers through Redis and whichever API copy holds the socket
  → a new ticket is also queued to Kafka (ticket.escalated) → n8n → Slack
```

### Key design decisions

- **Tenant isolation is enforced in the database queries** (every query carries the company id, taken from the signed token, never from the request). Another company's record answers `404`, not `403`, so its existence is never revealed.
- **Services never call Kafka or Socket.io directly.** They announce in-process events; small *bridges* and *broadcasters* listen and forward them. This is what allowed the workers to move into their own process later without touching business code.
- **The AI makes one model call per message.** The final decision (answer or hand over) is plain, testable code, not the model's opinion.
- **The knowledge-base search is exact, not approximate.** pgvector cannot index vectors larger than 2000 dimensions with HNSW, and the embedding model produces 2048, so searches scan one company's passages. This is fast for thousands of passages.
- **Google tokens are never stored.** Google is used only to learn who is signing in.
- **Same-origin by default in production.** The browser calls `/api` and `/socket.io` on its own address, so there is no CORS and no second address to configure.

---

## Tech stack

| Area | Technology |
|---|---|
| **Frontend** | Next.js (App Router), React, TypeScript, Redux Toolkit, Tailwind CSS, Socket.io client |
| **Backend** | Node.js 22, Express, TypeScript, Socket.io (Redis adapter and emitter), zod, multer |
| **Database** | PostgreSQL 16 with pgvector, `node-pg-migrate` migrations |
| **Cache and coordination** | Redis (rate limits, OAuth state, de-duplication, Socket.io adapter) |
| **Messaging** | Apache Kafka (KRaft, KafkaJS) |
| **Auth** | JWT access tokens, rotating refresh tokens (httpOnly cookie), bcrypt, Google OAuth 2.0 + PKCE |
| **AI** | LangChain (retriever, text splitter, chat model), LangGraph (agent graph), RAG over pgvector, OpenRouter for the language model and embeddings |
| **Documents** | `pdf-parse` (PDF), `mammoth` (DOCX), plain text and Markdown |
| **Automation** | n8n (webhook workflows) |
| **Containers** | Docker, Docker Compose, Nginx, Docker Hub |
| **Orchestration** | Kubernetes (kustomize, StatefulSets, HPA, PodDisruptionBudgets), Traefik ingress, Argo CD (GitOps), local clusters with kind |
| **CI/CD** | GitHub Actions, Dependabot, kubeconform |
| **Testing** | Vitest, Supertest, Testing Library, Playwright, a fake Google, a fake embedder, and a fake language model |

---

## Project structure

```text
.
├── backend/
│   ├── migrations/                 # SQL migrations (node-pg-migrate)
│   ├── scripts/                    # smoke test, manual daily summary, fake Google server
│   ├── src/
│   │   ├── config/                 # env, db, redis, kafka, proxy
│   │   ├── shared/                 # errors, middleware, events bus, rate limiter, utils
│   │   ├── realtime/               # Socket.io server, auth, handlers, broadcasts
│   │   ├── features/               # one folder per feature
│   │   │   ├── auth/  oauth/  tenants/  users/  widget/
│   │   │   ├── conversations/  tickets/
│   │   │   ├── knowledge/          # upload, parsing, chunking, embeddings, ingestion worker
│   │   │   ├── ai/                 # retriever, LangGraph agent, decision rules, AI worker
│   │   │   ├── aiSettings/  automation/  health/
│   │   ├── server.ts               # API process
│   │   └── worker.ts               # background worker process
│   ├── tests/                      # helpers and system tests
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── app/                    # routes (thin files)
│   │   ├── features/               # auth, conversations, knowledge, tickets, aiSettings, account, widget, realtime
│   │   ├── shared/  lib/  store/
│   ├── e2e/                        # Playwright browser tests
│   └── Dockerfile
├── nginx/default.conf              # reverse proxy for Docker Compose
├── automation/                     # importable n8n workflow
├── k8s/                            # kustomize manifests, kind config, Argo CD bootstrap
├── docker-compose.yml              # the whole stack in one command
└── .github/                        # CI/CD workflows and Dependabot
```

Both projects use **feature folders**: everything about a feature (routes, controller, service, repository, schemas, tests) lives together. Inside a backend feature, a request always flows `routes → controller → service → repository`, and only the repository writes SQL.

---

## Getting started

### Prerequisites

| Tool | Needed for |
|---|---|
| **Docker** with Compose v2 | Options A and C, and the databases in option B |
| **Node.js 22** and npm | Option B |
| **kind, kubectl, helm** | Option C |
| An **OpenRouter API key** ([openrouter.ai](https://openrouter.ai)) | The AI assistant and document embeddings |
| A **Google OAuth client** (optional) | "Continue with Google" |
| **n8n** (optional) | Slack/webhook alerts and the daily summary |

> **Free-tier note.** The defaults use two free OpenRouter models. Free models allow roughly 20 requests per minute and 50 per day (more once you have bought credits), and each customer message costs two requests (one embedding, one chat). Free endpoints may also log prompts, so use test documents only.

### Option A: Docker Compose (fastest)

Runs PostgreSQL, Redis, Kafka, the API, a separate worker, the website, and Nginx.

```bash
git clone https://github.com/Raza181261/support_mind.git
cd support_mind

# Secrets for the stack (this file is git-ignored)
cat > .env <<EOF
POSTGRES_PASSWORD=$(openssl rand -hex 16)
JWT_ACCESS_SECRET=$(openssl rand -hex 32)
OPENROUTER_API_KEY=paste-your-openrouter-key-here
EOF

docker compose up -d --build
docker compose ps          # postgres, redis, kafka, api, web, nginx become "healthy"; migrate exits (0)
```

Open **http://localhost:8080** and create a company. To verify the running stack from the outside:

```bash
cd backend && npm ci && npm run smoke
```

Useful variations:

```bash
docker compose up -d --scale api=2 && docker compose restart nginx   # two API copies behind Nginx
docker compose --profile automation up -d                            # also start n8n (http://localhost:5679)
docker compose logs -f worker                                        # follow the background worker
docker compose down                                                  # stop, keep data (add -v to delete it)
```

Compose publishes only port **8080**. PostgreSQL, Redis, and Kafka are not reachable from your computer, so they never clash with development services.

### Option B: Local development

Run the three infrastructure services in Docker and the apps with Node.

**1. Infrastructure**

```bash
# PostgreSQL 16 with pgvector (user supportmind / password supportmind_dev)
docker run -d --name supportmind-db -p 5432:5432 \
  -e POSTGRES_USER=supportmind -e POSTGRES_PASSWORD=supportmind_dev -e POSTGRES_DB=supportmind \
  -v supportmind_pgdata:/var/lib/postgresql/data pgvector/pgvector:pg16
docker exec supportmind-db psql -U supportmind -d postgres -c "CREATE DATABASE supportmind_test OWNER supportmind;"

# Redis (database 0 for development, database 1 for tests)
docker run -d --name supportmind-redis -p 6379:6379 redis:7-alpine

# Kafka (single node, KRaft)
docker run -d --name supportmind-kafka --restart unless-stopped -p 9092:9092 apache/kafka:4.3.1
```

**2. Backend**

```bash
cd backend
npm ci

cat > .env <<EOF
PORT=5000
NODE_ENV=development
CLIENT_URL=http://localhost:3000
DATABASE_URL=postgresql://supportmind:supportmind_dev@localhost:5432/supportmind
REDIS_URL=redis://localhost:6379/0
KAFKA_BROKERS=localhost:9092
JWT_ACCESS_SECRET=$(openssl rand -hex 32)
OPENROUTER_API_KEY=paste-your-openrouter-key-here
EOF

cp .env.ci .env.test             # test settings (no real secrets)
npm run migrate -- up            # development database
npm run migrate:test -- up       # test database
npm run dev                      # http://localhost:5000
```

In development the workers run inside the API process. The log shows `[ingestion] worker ready`, `[ai] worker ready`, and (if configured) `[automation] worker ready`.

**3. Frontend**

```bash
cd frontend
npm ci
echo "NEXT_PUBLIC_API_URL=http://localhost:5000" > .env.local
npm run dev                      # http://localhost:3000
```

### Option C: Kubernetes with Argo CD

A local cluster (kind) where **Argo CD deploys automatically** whenever CI publishes new images.

```bash
# Tools: kubectl, helm, kind (see their install pages)
docker compose down                       # the cluster also uses port 8080
cd k8s
./bootstrap.sh                            # cluster, Traefik, metrics-server, Argo CD, secrets, the Application
kubectl -n argocd get application supportmind -w     # wait for Synced and Healthy
kubectl -n supportmind get pods
```

Then open **http://localhost:8080** and run `cd backend && npm run smoke`.

| Task | Command |
|---|---|
| Open the Argo CD screen | `kubectl -n argocd port-forward svc/argocd-server 8081:443`, then `https://localhost:8081` |
| Initial admin password | `kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' \| base64 -d` |
| Is the cluster running what git says? | `./k8s/versions.sh` |
| Deploy by hand, without Argo CD | `./k8s/deploy.sh <dockerhub-user> <image-tag>` |
| Delete the cluster | `kind delete cluster --name supportmind` |

Before the first run, `bootstrap.sh` needs the root `.env` from Option A. The cluster Secret is created from it and never stored in git.

---

## Configuration

All configuration is environment variables. **Never commit real secrets.** `.env` files are git-ignored. `backend/.env.ci` contains test values only.

### Backend (`backend/.env`)

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | *required* | PostgreSQL connection string |
| `REDIS_URL` | *required* | Redis connection string (use `/0` for development, `/1` for tests) |
| `JWT_ACCESS_SECRET` | *required* | At least 32 characters. Signs access tokens. |
| `PORT` | `5000` | API port |
| `NODE_ENV` | `development` | `production` turns on secure cookies and refuses test-only settings |
| `CLIENT_URL` | `http://localhost:3000` | Public address of the website: the CORS origin and where OAuth sends people back |
| `ACCESS_TOKEN_TTL_SECONDS` | `900` | Access token lifetime (15 minutes) |
| `REFRESH_TOKEN_TTL_DAYS` | `7` | Refresh token lifetime |
| `GUEST_TOKEN_TTL_SECONDS` | `86400` | Visitor token lifetime |
| `RATE_LIMIT_ENABLED` | `true` | Redis-backed rate limits |
| `TRUST_PROXY` | `0` | How many proxies stand in front of the API (`1` behind Nginx or Traefik) |
| `COOKIE_SECURE` | `true` in production | Set `false` only for plain-HTTP testing on localhost |
| `WORKERS_IN_API` | `true` | `false` when workers run in their own process (containers) |
| `WORKER_TYPES` | `ingestion,ai,automation` | Which consumers a worker process runs |
| `WORKER_HEALTH_PORT` | `0` (off) | Port for the worker's `/live` and `/ready` probes |
| **Kafka** | | |
| `KAFKA_BROKERS` | `localhost:9092` | Comma-separated brokers |
| `KAFKA_TOPIC_PREFIX` | empty | Prefix for topic names (tests use unique prefixes) |
| `KAFKA_CONSUMER_GROUP` | `supportmind-ingestion` | Also `AI_CONSUMER_GROUP`, `AUTOMATION_CONSUMER_GROUP` |
| `INGESTION_WORKER` | `true` | Turn the document pipeline off |
| **Embeddings** | | |
| `OPENROUTER_API_KEY` | empty | Used for embeddings and the language model unless overridden |
| `EMBEDDING_URL` | `https://openrouter.ai/api` | Any server that speaks the OpenAI embeddings format |
| `EMBEDDING_MODEL` | `nvidia/nemotron-3.5-embed-1b:free` | Embedding model |
| `EMBEDDING_DIMENSIONS` | `2048` | **Must match the database column.** Changing the model's size needs a migration. |
| `EMBEDDING_API_KEY` | falls back to `OPENROUTER_API_KEY` | |
| `EMBEDDING_BATCH_SIZE` | `32` | Texts per request |
| `EMBEDDING_TIMEOUT_MS` | `60000` | |
| `EMBEDDING_QUERY_PREFIX` / `EMBEDDING_DOCUMENT_PREFIX` | empty | Some models want a label in front of questions or documents |
| **Language model** | | |
| `AI_ENABLED` | `true` | Master switch for the assistant |
| `LLM_MODEL` | `baidu/ernie-5.5-flash-preview:free` | Chat model |
| `LLM_BASE_URL` | `https://openrouter.ai/api/v1` | Any OpenAI-compatible endpoint |
| `LLM_API_KEY` | falls back to `OPENROUTER_API_KEY` | |
| `LLM_TIMEOUT_MS` / `LLM_MAX_TOKENS` | `45000` / `1500` | |
| **n8n automation** | | |
| `N8N_WEBHOOK_BASE_URL` | empty | e.g. `http://localhost:5678/webhook`. Automation is off while this or the token is empty. |
| `N8N_WEBHOOK_TOKEN` | empty | Shared secret sent as the `X-SupportMind-Token` header |
| `DAILY_SUMMARY_HOUR_UTC` | `8` | Hour (UTC) after which the daily summary is sent |
| `AUTOMATION_TIMEOUT_MS`, `AUTOMATION_MAX_ATTEMPTS`, `AUTOMATION_RETRY_DELAY_MS` | `10000`, `4`, `1000` | Delivery retries |
| **Google login** | | |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | empty | Login with Google is off while empty |
| `GOOGLE_REDIRECT_URI` | `http://localhost:PORT/api/auth/google/callback` | Must match the address registered in Google Cloud |
| **Test-only** | | |
| `EMBEDDING_PROVIDER=fake`, `LLM_PROVIDER=fake` | | Deterministic fakes for browser tests. The server refuses to start with them in production. |
| `GOOGLE_AUTH_URL`, `GOOGLE_TOKEN_URL`, `GOOGLE_JWKS_URL`, `GOOGLE_ISSUER` | | Point at a fake Google. Refused in production. |

### Frontend (`frontend/.env.local`)

| Variable | Default | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:5000` | API address. Use `same-origin` when the API sits behind the same address as the site (Compose, Kubernetes). It is **baked in at build time**. |

### Docker Compose (root `.env`)

| Variable | Required | Description |
|---|---|---|
| `POSTGRES_PASSWORD` | yes | Database password |
| `JWT_ACCESS_SECRET` | yes | Token signing secret |
| `OPENROUTER_API_KEY` | for AI | Embeddings and chat model |
| `PUBLIC_URL` | no | Defaults to `http://localhost:8080` |
| `COOKIE_SECURE` | no | Defaults to `false` for plain HTTP. Keep `true` behind real HTTPS. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | no | Register `http://localhost:8080/api/auth/google/callback` in Google Cloud |
| `N8N_WEBHOOK_BASE_URL`, `N8N_WEBHOOK_TOKEN` | no | e.g. `http://n8n:5678/webhook` with the `automation` profile |

### GitHub Actions secrets

| Secret | Purpose |
|---|---|
| `DOCKERHUB_USERNAME` | Docker Hub user that owns `supportmind-backend` and `supportmind-web` |
| `DOCKERHUB_TOKEN` | Docker Hub access token with Read & Write permission |

---

## Using the product

1. **Sign up** at `/register` (or "Sign up with Google"). You become the admin of a new company.
2. **Upload documents** under **Knowledge**. Watch each file go *Waiting → Processing → Ready*. If one fails, the page shows why, and you can re-index it.
3. **Try the search box** on the same page. It shows which passages the AI would find for a question, with match scores.
4. **Tune the AI** under **AI assistant**. If it hands over too often, lower *Minimum match*. If it answers things it should not, raise it.
5. **Share the chat link** from **Settings**, or embed it:
   ```html
   <iframe src="https://YOUR_SITE/chat/YOUR_WIDGET_KEY" width="380" height="560" style="border:0"></iframe>
   ```
6. **Add agents** under **Settings → Team**.
7. **Work conversations** in the **Inbox** (live) and **Tickets** (every escalation, with the AI's summary).
8. **Connect Google** under **Account** so you can sign in with it later.

| Page | Who | Purpose |
|---|---|---|
| `/login`, `/register` | everyone | Sign in or create a company |
| `/dashboard` | admin, agent | Live inbox and chat |
| `/dashboard/tickets` | admin, agent | Escalations |
| `/dashboard/knowledge` | admin, agent (read-only) | Documents and test search |
| `/dashboard/ai` | admin | Assistant settings |
| `/dashboard/settings` | admin | Chat link, embed code, team |
| `/dashboard/account` | admin, agent | Account and Google connection |
| `/chat/<widgetKey>` | visitors | The customer chat |

---

## How the AI assistant decides

For each customer message the **LangGraph** agent runs three steps:

```
retrieve  →  generate  →  decide
```

1. **Retrieve.** A LangChain retriever embeds the question and finds the closest passages **of that company only**. If the company has no documents at all, the assistant hands over without calling the model.
2. **Generate.** One model call receives the numbered passages, the last few messages, and the question, and must answer with a JSON object (intent, answer, which passages it used, confidence, a one-line summary, a priority). The reply is validated with zod, and anything unreadable becomes a hand-over.
3. **Decide.** Plain code makes the final call:

| Situation | Result |
|---|---|
| Customer asks for a person | Hand over (`customer_requested`) |
| Customer is angry or reports a serious problem | Hand over (`complaint`), priority at least *high* |
| Greeting or thanks | Short answer, no sources |
| Question, but no cited passage is close enough (`minMatchScore`) | Hand over (`no_knowledge`) |
| Question, but the model is not sure enough (`minConfidence`) or asks for a human | Hand over (`low_confidence`) |
| Question with a close passage and enough confidence | **Answer, with sources** |
| Embedding service or model failed, or the answer is unreadable | Hand over (`ai_error`) |
| Company exceeded the AI rate limit | Hand over (`ai_busy`) |

A hand-over creates a ticket (one active ticket per conversation, enforced by the database), sets the conversation to *escalated*, and posts a fixed, friendly message to the customer. The assistant stays out of a conversation once it is escalated, closed, or assigned to an agent, and it ignores messages older than 10 minutes.

**Per-company settings** (admin page): `enabled` (on), `minConfidence` (0.6), `minMatchScore` (0.25), `maxPassages` (4). Calibrate `minMatchScore` with the Knowledge search box: ask a few questions your documents answer and a few they do not, then pick a value between the two groups of scores.

---

## Integrations

### n8n (ticket alerts and daily summary)

1. Run n8n (`docker compose --profile automation up -d`, or your own).
2. Create a **Header Auth** credential with the header name `X-SupportMind-Token` and your shared token as the value.
3. Import `automation/supportmind.workflow.json`, set the credential on both **Webhook** nodes, paste your Slack incoming-webhook URL (or a [webhook.site](https://webhook.site) URL for testing) into both **HTTP Request** nodes, then **Save** and **Publish**.
4. Set `N8N_WEBHOOK_BASE_URL` and `N8N_WEBHOOK_TOKEN` for the backend.

When a ticket is created, the event goes to Kafka (`ticket.escalated`) and a worker posts it to n8n. Delivery is retried with growing waits. If n8n keeps failing, the alert is parked in the dead-letter topic `ticket.escalated.dead` instead of being lost. A Redis check prevents duplicate alerts. Once a day (after `DAILY_SUMMARY_HOUR_UTC`) one summary per active company is sent. To send one immediately: `cd backend && npm run summary:now`.

### Google login

1. In Google Cloud: **Google Auth Platform** → configure the app (External audience) → add your Google accounts as **test users** → **Clients → Create client → Web application**.
2. Add the redirect URI that matches where your API is reached:
   - development: `http://localhost:5000/api/auth/google/callback`
   - Compose or Kubernetes: `http://localhost:8080/api/auth/google/callback`
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

How it behaves: the flow uses the Authorization Code grant with **PKCE**, a single-use `state` tied to the browser by a cookie, and a `nonce`. The ID token is verified (RS256 only, issuer, audience, expiry, nonce, verified email). **Google is never linked automatically by email.** A new company can sign up with Google, and an existing password account connects Google from the Account page.

### Embedding and language models

Both go through OpenRouter by default, but any OpenAI-compatible server works. Change `EMBEDDING_URL`/`EMBEDDING_MODEL` and `LLM_BASE_URL`/`LLM_MODEL`. If the embedding model produces a different vector size, update `EMBEDDING_DIMENSIONS` **and** add a migration for the column (the table is rebuilt and documents need re-indexing).

---

## API reference

All endpoints are under `/api`. Authenticated routes need `Authorization: Bearer <access token>`. Errors look like `{ "message": "..." }`, and validation errors add `errors: [{ field, message }]`.

### Authentication and accounts

| Method and path | Auth | Description |
|---|---|---|
| `POST /auth/register-tenant` | public | Create a company and its admin |
| `POST /auth/login` | public | Log in. Returns an access token and sets the refresh cookie. |
| `POST /auth/refresh` | cookie | Rotate the refresh token, return a new access token |
| `POST /auth/logout` | cookie | Revoke the refresh token |
| `GET /auth/me` | token | The current user |
| `GET /auth/providers` | public | `{ google: boolean }` |
| `POST /auth/google/start` | public | `{ intent: "login" }` or `{ intent: "register", companyName }` returns `{ url }` |
| `POST /auth/google/link-start` | token | Start connecting Google to the current account |
| `GET /auth/google/callback` | browser | Where Google sends the person back |
| `GET /account` | admin, agent | Email, role, whether a password is set, Google status |
| `DELETE /account/google` | admin, agent | Disconnect Google (refused if it is the only way to sign in) |

### Company and team

| Method and path | Auth | Description |
|---|---|---|
| `GET /tenant` | admin | Company info and the chat link key |
| `GET /users`, `POST /users`, `DELETE /users/:id` | admin | Manage agents and admins |
| `POST /widget/session` | public | Create an anonymous visitor from a widget key |

### Conversations

| Method and path | Auth | Description |
|---|---|---|
| `POST /conversations` | visitor | Start a conversation |
| `GET /conversations?status=&limit=` | any role | Visitors see their own, staff see the whole company |
| `GET /conversations/:id`, `GET /conversations/:id/messages?limit=` | any role | Read |
| `POST /conversations/:id/messages` | any role | Send a message (`{ content }`) |
| `POST /conversations/:id/assign`, `POST /conversations/:id/close` | admin, agent | Take over, or close |

### Knowledge base

| Method and path | Auth | Description |
|---|---|---|
| `GET /knowledge/sources` | admin, agent | List documents with status and errors |
| `POST /knowledge/sources` | admin | Upload (`multipart/form-data`, field `file`, TXT/MD/PDF/DOCX, up to 10 MB). Answers `202`. |
| `POST /knowledge/sources/:id/reindex`, `DELETE /knowledge/sources/:id` | admin | Re-process or delete |
| `POST /knowledge/search` | admin, agent | `{ query, limit }` returns matching passages with scores |

### Tickets and assistant settings

| Method and path | Auth | Description |
|---|---|---|
| `GET /tickets?status=active\|done&limit=` | admin, agent | List escalations |
| `PATCH /tickets/:id` | admin, agent | Change `status` and/or `priority` |
| `GET /ai/settings`, `PUT /ai/settings` | admin | Read or save the assistant settings |

### Health

| Path | Meaning |
|---|---|
| `GET /health/live` | The process is running (no database check) |
| `GET /health` | Ready: the database answers |

---

## Real-time events

Socket.io clients connect with `io(url, { auth: { token }, transports: ["websocket"] })`. The server closes the socket when its token expires (`auth:expired`), and the client reconnects with a fresh one.

| Direction | Event | Payload |
|---|---|---|
| client → server | `conversation:join` / `conversation:leave` | `{ conversationId }` (needs access to that conversation) |
| client → server | `message:send` | `{ conversationId, content }`, answered with `{ ok, data \| error }` |
| client → server | `typing` | `{ conversationId, isTyping }` |
| server → client | `message:new` | a message (to the conversation and to the company's staff) |
| server → client | `conversation:new`, `conversation:updated` | a conversation (staff, and the conversation's room) |
| server → client | `ticket:new`, `ticket:updated` | a ticket (staff only) |
| server → client | `typing` | `{ conversationId, userId, role, isTyping }` |
| server → client | `assistant:working` | `{ conversationId, working }` |
| server → client | `auth:expired` | none |

---

## Data model

| Table | Purpose |
|---|---|
| `tenants` | Companies: name, plan, widget key, `settings` (JSON, includes the `ai` settings) |
| `users` | Admins, agents, and anonymous visitors (`role`), with a nullable password hash |
| `oauth_accounts` | Linked Google identities (`provider`, `provider_user_id`) |
| `refresh_tokens` | Hashed refresh tokens with expiry and revocation |
| `conversations`, `messages` | Chats. A message has a sender (`customer`, `ai`, `agent`) and optional `citations` (JSON). |
| `tickets` | Escalations: reason, priority, status, AI summary. At most one active ticket per conversation. |
| `knowledge_sources`, `source_files` | Uploaded documents: status, error, chunk count, and the file itself |
| `knowledge_chunks` | Passages with their `vector(2048)` embedding, always filtered by company |
| `feedback` | Reserved for answer ratings |

Schema changes live in `backend/migrations/` and run with `npm run migrate -- up` (in containers, a one-off migration job runs first).

---

## Background processing

| Kafka topic | Producer | Consumer | Purpose |
|---|---|---|---|
| `document.uploaded` | API | ingestion worker | Parse, chunk, embed, and store a document |
| `message.created` | API (a bridge) | AI worker | Answer or escalate a customer message |
| `ticket.escalated` | AI worker (a bridge) | automation worker | Alert n8n |
| `ticket.escalated.dead` | automation worker | (manual replay) | Alerts that could not be delivered |

Topics have three partitions. Messages are keyed (by document, conversation, or ticket), so related messages stay in order. Workers are idempotent, so a message delivered twice does no harm, and expected failures (a broken PDF, an unreadable model answer) are recorded on the record instead of retried forever.

**One image, three commands:** `node dist/server.js` (API), `node dist/worker.js` (worker), and the migration job. In containers the API runs with `WORKERS_IN_API=false`. The worker has no browser connections, so it reaches them by publishing through **Redis** (`@socket.io/redis-emitter`) to the API copies.

---

## Testing

| Level | What | Command |
|---|---|---|
| **Unit** | Single functions with mocked neighbours: decision rules, token handling, parsers, reducers | `npm run test:unit` |
| **Integration** | Real PostgreSQL and Redis through the real routes and sockets, including tenant isolation | `npm run test:integration` |
| **System** | Real Kafka, a real server, real HTTP and WebSockets, and a fake n8n and fake Google | `npm run test:system` |
| **Browser (end to end)** | Playwright in a real Chromium against the real backend, with fake model, embeddings, and Google | `cd frontend && npm run test:e2e` |
| **Smoke** | A running stack, checked from outside (health, sign-up, WebSockets through the proxy, live chat) | `cd backend && npm run smoke` |

```bash
# Backend: needs PostgreSQL (test database), Redis (db 1), and Kafka
cd backend && npm test

# Frontend: unit and component tests (no services needed)
cd frontend && npm test

# Browser tests: start Kafka, and stop your own dev servers (they use ports 3100, 5001 and 5002)
cd frontend && npx playwright install --with-deps chromium && npm run test:e2e
```

Tests **never call a real external service**: a deterministic fake embedder, a rule-based fake language model, and a fake Google (a small identity provider that checks PKCE and signs real RS256 tokens) replace them. Each backend test file uses its own Kafka topics and consumer group, and the test setup refuses to run against a database or Redis database that is not a test one.

---

## CI/CD and deployment

**On every push and pull request** (`.github/workflows/ci.yml`):

```
backend   → type-check and compile → migrate → all backend tests (Postgres, Redis, Kafka as services)
frontend  → lint (reported) → tests → production build
e2e       → Playwright browser tests                        (after backend and frontend)
stack     → build the images → start the Compose stack → smoke test
            └─ on main or a v* tag only: push the SAME tested images to Docker Hub
               as  latest,  sha-<commit>  and (for tags)  v1.2.3
gitops    → on main: write the new tag into k8s/overlays/local/kustomization.yaml and commit it
k8s-manifests → render the manifests and validate them against Kubernetes schemas
```

**Argo CD** watches `k8s/overlays/local` in this repository and applies new commits, so a release deploys itself a few minutes after the images are published. Order is enforced with sync waves: namespace, settings, PostgreSQL/Redis/Kafka, the migration job, then the apps. A rollback is `git revert` of the tag commit. Self-heal and prune are on, so manual changes in the cluster are reverted.

**Kubernetes layout** (`k8s/`): StatefulSets with persistent volumes for PostgreSQL, Redis, and Kafka; Deployments for `api` (autoscaled between 2 and 5 pods on CPU), `worker`, and `web`; startup, liveness, and readiness probes; resource requests and limits; PodDisruptionBudgets; non-root containers; and an Ingress served by Traefik (Ingress-NGINX is retired).

To publish releases you need two Docker Hub repositories (`supportmind-backend`, `supportmind-web`) and the two GitHub secrets listed under [Configuration](#configuration). Tag a release with `git tag v1.0.0 && git push origin v1.0.0`.

---

## Security

What is in place:

- **Passwords** hashed with bcrypt. Login errors never reveal whether an email exists, and the response time is the same either way.
- **Short-lived JWT access tokens** (kept in memory only) and **rotating refresh tokens** (httpOnly, `SameSite=Strict`, path-restricted, stored hashed). Reusing an old refresh token revokes every session of that user.
- **Tenant isolation** on every query, with the company taken from the signed token. Other companies' records answer `404`.
- **Rate limits** (Redis) on login, sign-up, visitor sessions, messages, uploads, search, AI replies, and OAuth.
- **Input validation** with zod on every body and query, validated file types (extension and file signature), a 10 MB upload limit, and parameterised SQL.
- **OAuth** with PKCE, single-use state bound to the browser, nonce, strict ID-token verification, and no automatic account linking.
- **Prompt-injection hygiene**: documents and customer text are labelled as data in the prompt, model output is validated, and the code does nothing with it except store text.
- **Containers** run as a non-root user with dropped capabilities. Secrets are never in images or git. Test-only fake providers refuse to start in production.
- Helmet security headers, strict CORS, and `trust proxy` configured for the proxy in front.

What to know:

- Free-tier model endpoints may log prompts. **Do not upload confidential documents** until you use a model whose data policy you accept.
- Password sign-ups do not verify email addresses, and there is no password-reset flow yet.
- The project has not had an independent security review.

---

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| Every customer message is handed to a human, and the log says `(429)` | The free model's limit is used up. Wait for the reset, or buy a few dollars of OpenRouter credit. |
| A document shows **Failed** | Read the message on the row. Typical causes: a scanned PDF without text, an embedding service error, or no credits. Fix it and press **Re-index**. |
| Uploads answer `503` | Kafka is not reachable. Start it, then press **Re-index** on the failed document. |
| The AI never answers (`[ai] ... skipped` in the log) | AI is switched off on the AI assistant page, the conversation is already escalated or assigned to an agent, or the message is older than 10 minutes. Start a new chat. |
| Login works, but you are sent back to the login page (Docker or Kubernetes) | Cookies are `Secure` over plain HTTP. Set `COOKIE_SECURE=false` for `http://localhost`. |
| Google: `redirect_uri_mismatch` | The redirect address in Google Cloud must equal `GOOGLE_REDIRECT_URI` exactly. |
| Google: access blocked | The Google account is not in the project's **test users**. |
| Google: `unavailable` after signing in | The backend cannot reach Google's token or key servers. Check the `[oauth]` line in the backend log. |
| Port 8080 is already in use | Docker Compose and the local Kubernetes cluster both use it. Stop one of them. |
| `ImagePullBackOff` in Kubernetes | The image tag does not exist on Docker Hub, or the repositories are private and need pull credentials. |
| Browser tests fail to start | Stop your own `npm run dev` servers and make sure Kafka is running. |

---
