# NovaGrapple CRM

An internal tool for tracking outreach to Brazilian Jiu-Jitsu instructors and gyms for [NovaGrapple](https://www.novagrapple.com).

It keeps prospects, gyms, message history, and follow-up dates in one place. It is also where I practice backend engineering and running a small production system on AWS, so the infrastructure is part of the project.

The live app is private and requires an account. There is no public sign-up.

## What it does

- Tracks each prospect from first contact to signed up or not interested.
- Logs sent and received messages, and suggests a follow-up 3 days after a sent message.
- Catches duplicate prospects, even when the same profile link or phone number is written differently.
- Exports prospects, messages, and gyms as CSV.
- Lets Claude look up prospects and read message history through a read-only MCP server.

It never sends messages. Every message is written and sent by a person.

## Architecture

```mermaid
flowchart LR
    Browser --> CF[Cloudflare]
    Claude[Claude, over MCP] --> CF
    CF -->|pages| Web[React app]
    CF -->|/api| Tunnel

    subgraph AWS
        subgraph Task[Fargate task]
            Tunnel[Cloudflare Tunnel]
            API[Express API]
        end
        LB[Private load balancer]
        DB[(RDS PostgreSQL)]
        Tunnel --> LB --> API --> DB
    end
```

| Part | Built with |
| --- | --- |
| `web/` | React, TypeScript, Vite |
| `api/` | Node.js, Express, TypeScript, Zod, Drizzle, PostgreSQL |
| `infra/` | Terraform for the network, containers, database, and release permissions |
| `.github/` | GitHub Actions for checks and releases |

## Decisions and tradeoffs

**A tunnel instead of a public load balancer.** The tunnel connects out to Cloudflare, so the load balancer and database stay private.

**Containers in public subnets.** They need to reach the internet, and a NAT gateway would cost over $30 a month. Security groups only allow traffic to the API from the load balancer.

**One copy of the API and database.** This keeps costs down for an internal tool. The tradeoff is downtime if either fails. The database keeps 7 days of backups.

**Organization boundaries in the database.** Queries are scoped to the signed-in user's organization. Foreign keys also include the organization, so a prospect cannot point to another organization's gym.

**Login limits before password checks.** Attempts are counted first, so simultaneous guesses cannot all get through. Password checks also have a concurrency limit because each one uses about 128 MB of memory.

**Read-only access for Claude.** The MCP server has two tools: search prospects and read messages. Each personal key expires after 90 days and is stored only as a hash. Phone and email fields are left out of results, although message text is returned as written.

## Releases

Every pull request runs formatting, type, build, and test checks. Database tests run against a real PostgreSQL instance.

After a merge to `main`, a release waits for approval and then:

1. Checks that it is still the newest commit.
2. Builds the website and the API image.
3. Signs in to AWS with temporary credentials from GitHub, with no stored AWS keys.
4. Runs database migrations.
5. Releases the API. AWS returns to the previous version if the new one cannot start.
6. Publishes the website and checks that the new version is live.

Migrations are not rolled back automatically, so each one needs to work with the previous API version too.

## Run it locally

You need Docker and Node.js 22.18 or newer.

Create your settings file, then replace the placeholder password in both places:

```bash
cp .env.example .env
```

Start the database and the API:

```bash
docker compose up -d --wait
cd api
npm ci
npm run db:migrate
npm run account:create
npm run dev
```

In a second terminal, start the website:

```bash
cd web
npm ci
npm run dev
```

Open the address that Vite prints and sign in with the account you created.

## Tests

In `api/`, with the database running for the second command:

```bash
npm test
npm run test:db
```

In `web/`:

```bash
npm test
```
