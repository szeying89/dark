# TravelEase AWS — E2E Test Fixture

A sample 3-tier travel booking platform for end-to-end pipeline testing.

## Components

- **End User (Browser)** and **Mobile App** — external actors
- **WAF/CDN** and **API Gateway** — DMZ components  
- **Web Application**, **Booking Service**, **Payment Service** (PCI scope), **Notification Service** — application tier
- **User DB**, **Booking DB**, **Redis Cache**, **S3** — data tier
- **CI/CD Pipeline**, **Monitoring**, **Secrets Manager** — infrastructure

## Expected analysis results

- RAPIDS coverage: all 6 letters (R/A/P/I/D/S) should have ≥1 path
- Ransomware (R): UserDB, BookingDB missing backup mention
- Application (A): WebApp, BookingService, PaymentService (public-facing)
- Phishing (P): End User, MobileApp as external actors
- Insider (I): CI/CD → direct deploy access
- DoS (D): WAF/APIGW public-facing
- Supply Chain (S): CI/CD Pipeline, ThirdParty dependencies
- Confidence: ≥ 60%
- Pivot nodes: API Gateway (appears in all flows)

## Usage

```bash
# Upload via API
curl -X POST http://localhost:3001/api/projects \
  -H "Content-Type: application/json" \
  -d '{"name": "TravelEase E2E Test"}'

# Then create a session and POST the Mermaid diagram to /api/sessions/:id/analyze
```
