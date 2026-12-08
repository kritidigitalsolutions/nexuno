# Bhiyu Universum — App API Documentation

Simple, focused REST APIs for the mobile/web app covering **Terms & Conditions**, **FAQs**, and **Help & Support**.

- **Base URL (Local):** `http://localhost:8080/api`
- **Postman Collection:** [`postman.json`](./postman.json) (Import into Postman — `baseUrl` is preconfigured)

## Admin UI design

- [Bhiyu design system](./DESIGN_SYSTEM.md): Current project guidance and shared styles.
- [Badge Design System reference](./BADGE_DESIGN_SYSTEM.md): The original badge specification used for palette and component references.


---

## Endpoints

| Screen / Feature | Method & Path | Description |
| --- | --- | --- |
| Health | `GET /api/health` | Server and MongoDB status |
| Terms & Conditions | `GET /api/app/terms-and-conditions` | Intro, numbered items (1–8), `contactEmail`, `footer`, and `body` |
| FAQ | `GET /api/app/faqs` | Published FAQs list (`?category=` and `?search=` optional) |
| Help & Support | `GET /api/app/help-support` | Complete screen payload: banner text, `supportEmail`, `issueTypes`, and `faqs` |
| Contact Support | `POST /api/app/help-support` | Submit a support request (`subject`, `email`, `type`, `message`) |

---

## Payload Shapes

### 1. Terms & Conditions (`GET /api/app/terms-and-conditions`)
```json
{
  "success": true,
  "data": {
    "title": "Terms & Conditions",
    "intro": "By accessing or using Bhiyu Universum, you agree to the following terms:",
    "items": [
      {
        "order": 1,
        "title": "Account",
        "text": "Provide accurate information and keep your login credentials secure."
      }
    ],
    "contactEmail": "support@bhiyuuniversum.com",
    "footer": "By continuing to use Bhiyu Universum, you acknowledge and accept these Terms & Conditions.",
    "body": "By accessing or using Bhiyu Universum, you agree to the following terms:\n\n...",
    "version": "1.0",
    "effectiveDate": "2026-12-01",
    "updatedAt": "2026-12-07T06:00:00.000Z"
  }
}
```

### 2. FAQs (`GET /api/app/faqs`)
Optional query params:
- `category`: `Subscription & Payments` | `Playback Problem` | `Account & Login` | `Other`
- `search`: keyword string

```json
{
  "success": true,
  "data": [
    {
      "id": "675401a1b2c3d4e5f6000001",
      "order": 1,
      "question": "How do I change my subscription?",
      "answer": "Go to My Space > Subscription and choose the plan you want. Your new plan starts from the next billing cycle.",
      "category": "Subscription & Payments",
      "updatedAt": "2026-12-07T06:00:00.000Z"
    }
  ],
  "total": 6
}
```

### 3. Help & Support (`GET /api/app/help-support`)
```json
{
  "success": true,
  "data": {
    "heading": "How can we help you?",
    "subtitle": "Find answers to common questions or contact our support team",
    "actionLabel": "Contact Support",
    "supportEmail": "support@bhiyuuniversum.com",
    "issueTypes": [
      "Subscription & Payments",
      "Playback Problem",
      "Account & Login",
      "Other"
    ],
    "faqs": [ ... ]
  }
}
```

### 4. Contact Support (`POST /api/app/help-support`)
Request body:
```json
{
  "subject": "Playback stops midway",
  "email": "user@example.com",
  "type": "Playback Problem",
  "message": "Video buffering every few minutes on mobile app."
}
```

Response (`201 Created`):
```json
{
  "success": true,
  "message": "Your support request has been submitted.",
  "data": {
    "id": "675402b1b2c3d4e5f6000010",
    "subject": "Playback stops midway",
    "email": "user@example.com",
    "type": "Playback Problem",
    "message": "Video buffering every few minutes on mobile app.",
    "state": "Open",
    "createdAt": "2026-12-07T06:20:00.000Z"
  }
}
```
