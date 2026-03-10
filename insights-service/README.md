# Business Insights Service

Flask service that reads Firestore **database `galc`** and produces cached business insights.

## Data flow (exact to current GALC schema)

1. Read business from `customers/{customerId}`.
2. Read team from `customers/{customerId}/members`.
3. Read booking references from `customers/{customerId}/idempotency` and use `booking_id`.
4. Resolve jobs by document id from `jobs/{booking_id}`.
5. Build metrics + recommendations.
6. Optionally generate company snapshot via Vertex AI.
7. Cache output in `business_insights/{customerId}`.

## Why this connection pattern is best practice

- Uses Cloud Run service account + Application Default Credentials (no key files).
- Uses Firestore client with explicit multi-database selection (`database=galc`).
- Initializes clients once and reuses them.
- Caches insights so selection reads are fast and cheap; refresh is explicit.

## API

- `GET /healthz`
- `GET /v1/businesses`
  - Query params:
    - `search`
    - `rankBy=health_score|days_since_last_booking|bookings_last_90_days|bookings_total|company_name|created_at|updated_at`
    - `rankOrder=asc|desc`
    - `paymentFilter=all|with|without`
    - `actionRequiredOnly=true|false`
    - `pageSize` / `scanLimit` / `pageToken`
- `GET /v1/businesses/{customerId}/insights`
  - Query params: `forceRefresh=true` or `rerun=true` to bypass cache.
- `POST /v1/businesses/{customerId}/insights/refresh`
  - Always recomputes and updates cache.
- `GET /v1/businesses/{customerId}/metrics`
  - Returns computed metrics and recommendations with cache support.

`/v1/businesses` includes health scoring and payment flags so the UI can rank and color-code accounts before loading full insight payloads.

## Configuration (hardcoded)

This service now uses hardcoded runtime config in `app.py`:

- `PROJECT_ID = "galc-456314"`
- `FIRESTORE_DATABASE_ID = "galc"`
- `FIRESTORE_CACHE_COLLECTION = "business_insights"`
- `VERTEX_LOCATION = "us-central1"`
- `VERTEX_MODEL_PRIMARY = "gemini-2.5-pro"`
- `VERTEX_MODEL_FALLBACK = "gemini-2.5-flash"`
- `ENABLE_VERTEX = true`

## Deploy to Cloud Run (Docker)

```bash
docker buildx build --platform linux/amd64 -t us-central1-docker.pkg.dev/galc-456314/cloud-run-source-deploy/insights-service .

docker push us-central1-docker.pkg.dev/galc-456314/cloud-run-source-deploy/insights-service

gcloud run deploy insights-service \
  --image us-central1-docker.pkg.dev/galc-456314/cloud-run-source-deploy/insights-service \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --service-account cloud-run-access-sa@galc-456314.iam.gserviceaccount.com
```

## Why Vertex can still show as disabled

Even with `ENABLE_VERTEX = true`, the service falls back to disabled mode if:

- Vertex SDK import fails at runtime.
- Vertex initialization fails (`vertexai.init` or model init).
- IAM/API access is missing for the deployed service account.

## Refresh cached snapshots after model/prompt changes

`/v1/businesses/{customerId}/insights` returns cached snapshots by default.  
After changing LLM model/prompt logic, run batch refresh:

```powershell
.\refresh-insights-batch.ps1
```

Optional throttle/limit:

```powershell
.\refresh-insights-batch.ps1 -MaxItems 20 -PauseMs 500
```
