# Bhiyu Universum Backend API

Node.js + Fastify + MongoDB (Mongoose) backend providing app APIs for **Terms & Conditions**, **FAQs**, and **Help & Support**.

> Postman collection and API documentation live in [`../doc/postman.json`](../doc/postman.json) and [`../doc/README.md`](../doc/README.md).

## Quick Start

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

Default base URL: `http://localhost:8080/api`

To manually seed default Terms & Conditions and FAQs:

```bash
npm run seed
```

## Endpoints

- `GET /api/health` — Service & MongoDB status
- `GET /api/app/terms-and-conditions` — Published Terms & Conditions (intro, 8 items, contactEmail, footer, body)
- `GET /api/app/faqs` — Published FAQs (supports `?category=` and `?search=`)
- `GET /api/app/help-support` — Help & Support banner, support email, issue types, and FAQs
- `POST /api/app/help-support` — Submit a Contact Support ticket (`subject`, `email`, `type`, `message`)

## Tests

```bash
npm test
```
