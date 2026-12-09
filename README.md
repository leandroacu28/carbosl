# ERP

Foundation of the ERP: first-start initialization, authentication, and roles.

- `backend/`: NestJS API with Prisma and MySQL, port 3001.
- `frontend/`: Next.js app, port 3000. It proxies `/api` to the backend.

## Prerequisites

- Node.js 22.13 or later (developed with 24) and npm
- A MySQL server (local development expects it on `localhost:3310`) with an empty database and a user for it

## Setup

1. Copy `backend/.example.env` to `backend/.env` and set `DATABASE_URL` and `JWT_SECRET`. `NODE_ENV` is required and has no default. Generate the secret with:

   ```sh
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```

2. Install, create the tables, and start the API:

   ```sh
   cd backend
   npm install
   npm run prisma:migrate
   npm run start:dev
   ```

3. In another terminal, start the frontend. Copy `frontend/.example.env` to `frontend/.env` only if the API is not on `http://localhost:3001`.

   ```sh
   cd frontend
   npm install
   npm run dev
   ```

4. Open `http://localhost:3000/init` and press **Inicializar sistema**. This creates the master user once; then sign in at `/login`.

API documentation is at `http://localhost:3001/api/docs` outside production.

> **Warning:** the default master credentials, `lacuna` / `demo`, are for development only. With `NODE_ENV=production` the API refuses to initialize unless `INIT_MASTER_PASSWORD` has at least 12 characters.

## Roles

| Role       | UI label      | Access                                         |
| ---------- | ------------- | ---------------------------------------------- |
| `MASTER`   | Maestro       | Everything; passes every role check            |
| `ADMIN`    | Administrador | Routes that allow `ADMIN`                      |
| `EMPLOYEE` | Empleado      | Routes that allow `EMPLOYEE` or have no limits |

## User management

**Configuraciones > Usuarios** (`/configuraciones/usuarios`, API under `/api/users`) lists, creates and edits users. There is no deletion: deactivate the user instead.

| Actor   | Can create and edit  |
| ------- | -------------------- |
| `MASTER` | `ADMIN`, `EMPLOYEE` |
| `ADMIN`  | `EMPLOYEE`          |

Both can also edit their own personal data and password, but not their own username, role or status, so the single `MASTER` cannot be locked out. Deactivation and role changes apply to the next request; a password change ends every other session of that user.

The migration `20261130000000_user_profile_and_audit` only adds nullable columns. To apply it, stop the API (on Windows it locks the Prisma engine), run `npm run prisma:generate` and `npm run prisma:migrate`, and start it again. Sessions opened before this version must sign in again.

## Checks

Run in either project: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. Tests need neither a database nor a `.env` file.

## Production notes

- Session cookies are `Secure` in production, so serve the app over HTTPS.
- `API_URL` must be set when building the frontend, because the rewrite is fixed at build time.
- Put a reverse proxy in front that overwrites `X-Forwarded-For`. Without one, clients can forge it and evade the per-IP limit of 5 logins per minute; the limit of 5 failed logins per minute per account still applies.
- Do not expose port 3001 publicly. The API trusts forwarded addresses from loopback only, so if the frontend runs on another host, adjust `trust proxy` in `backend/src/app.setup.ts`.
