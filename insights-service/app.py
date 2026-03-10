import hashlib
import json
import logging
import re
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone
from html import unescape
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

import requests
from flask import Flask, jsonify, request
from flask_cors import CORS
from google.api_core.exceptions import GoogleAPIError
from google.cloud import firestore

try:
    import vertexai
    from vertexai.generative_models import GenerationConfig, GenerativeModel
except Exception:  # pragma: no cover - dependency/runtime availability
    vertexai = None
    GenerativeModel = None
    GenerationConfig = None


logging.basicConfig(
    level="INFO",
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
LOGGER = logging.getLogger("insights-service")

PROJECT_ID = "galc-456314"
FIRESTORE_DATABASE_ID = "galc"
FIRESTORE_CACHE_COLLECTION = "business_insights"
VERTEX_LOCATION = "us-central1"
VERTEX_MODEL_PRIMARY = "gemini-3-pro-preview"
VERTEX_MODEL_FALLBACK = "gemini-2.5-pro"
VERTEX_MODEL_FINAL_FALLBACK = "gemini-2.5-flash"
ENABLE_VERTEX = True
LLM_SNAPSHOT_SCHEMA_VERSION = "2026-02-25-v3"

app = Flask(__name__)
CORS(app, resources={r"/v1/*": {"origins": "*"}})


def utc_now() -> datetime:
    return datetime.now(tz=timezone.utc)


def parse_datetime(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, dict) and "seconds" in value:
        try:
            return datetime.fromtimestamp(int(value["seconds"]), tz=timezone.utc)
        except Exception:
            return None
    if isinstance(value, str):
        normalized = value.replace("Z", "+00:00")
        try:
            parsed = datetime.fromisoformat(normalized)
            return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
        except ValueError:
            return None
    return None


def to_iso(value: Any) -> str | None:
    dt = parse_datetime(value)
    return dt.isoformat() if dt else None


def to_float(value: Any) -> float:
    if value is None:
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        sanitized = value.replace(",", "").replace("$", "").strip()
        if sanitized == "":
            return 0.0
        try:
            return float(sanitized)
        except ValueError:
            return 0.0
    return 0.0


def bool_query_arg(name: str, default: bool = False) -> bool:
    raw = request.args.get(name)
    if raw is None:
        return default
    return raw.lower() in {"1", "true", "yes", "on", "y"}


def int_query_arg(name: str, default: int, minimum: int, maximum: int) -> int:
    raw = request.args.get(name)
    if raw is None:
        return default
    try:
        parsed = int(raw)
    except ValueError:
        return default
    return max(minimum, min(maximum, parsed))


def deep_get(value: dict[str, Any], *path: str) -> Any:
    current: Any = value
    for key in path:
        if not isinstance(current, dict):
            return None
        current = current.get(key)
    return current


def json_ready(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, list):
        return [json_ready(v) for v in value]
    if isinstance(value, dict):
        return {k: json_ready(v) for k, v in value.items()}
    return value


def month_key(ts: datetime) -> str:
    return ts.strftime("%Y-%m")


def extract_json(text: str) -> dict[str, Any] | None:
    if not text:
        return None
    text = text.strip()
    if text.startswith("```"):
        lines = [line for line in text.splitlines() if not line.strip().startswith("```")]
        text = "\n".join(lines).strip()
    text = re.sub(r"^\s*json\s*", "", text, flags=re.IGNORECASE)
    try:
        parsed = json.loads(text)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        pass

    starts = [idx for idx, ch in enumerate(text) if ch == "{"]
    for start_idx in starts:
        candidate = extract_first_balanced_json_object(text[start_idx:])
        if not candidate:
            continue
        try:
            parsed = json.loads(candidate)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            continue
    return None


def safe_domain_from_email(email: str | None) -> str | None:
    if not isinstance(email, str) or "@" not in email:
        return None
    domain = email.split("@", 1)[1].strip().lower()
    if not domain or "." not in domain:
        return None
    blocked = {"gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "aol.com"}
    if domain in blocked:
        return None
    return domain


def extract_first_balanced_json_object(text: str) -> str | None:
    if not text:
        return None

    depth = 0
    in_string = False
    escaped = False
    start_idx = None

    for idx, ch in enumerate(text):
        if in_string:
            if escaped:
                escaped = False
                continue
            if ch == "\\":
                escaped = True
                continue
            if ch == '"':
                in_string = False
            continue

        if ch == '"':
            in_string = True
            continue
        if ch == "{":
            if depth == 0:
                start_idx = idx
            depth += 1
            continue
        if ch == "}":
            if depth == 0:
                continue
            depth -= 1
            if depth == 0 and start_idx is not None:
                return text[start_idx : idx + 1]
    return None


@dataclass
class FirestoreRepository:
    project_id: str | None
    database_id: str
    cache_collection: str

    def __post_init__(self) -> None:
        self.client = firestore.Client(project=self.project_id, database=self.database_id)

    def get_customer(self, customer_id: str) -> dict[str, Any] | None:
        snapshot = self.client.collection("customers").document(customer_id).get()
        if not snapshot.exists:
            return None
        data = snapshot.to_dict() or {}
        data["id"] = snapshot.id
        return data

    def get_members(self, customer_id: str) -> list[dict[str, Any]]:
        members_ref = (
            self.client.collection("customers").document(customer_id).collection("members")
        )
        results: list[dict[str, Any]] = []
        for snap in members_ref.stream():
            payload = snap.to_dict() or {}
            payload["id"] = snap.id
            results.append(payload)
        return results

    def get_booking_ids(self, customer_id: str) -> list[str]:
        idempotency_ref = (
            self.client.collection("customers").document(customer_id).collection("idempotency")
        )
        booking_ids: list[str] = []
        for snap in idempotency_ref.stream():
            payload = snap.to_dict() or {}
            booking_id = payload.get("booking_id")
            if isinstance(booking_id, str) and booking_id.strip():
                booking_ids.append(booking_id.strip())
        deduped = sorted(set(booking_ids))
        return deduped

    def get_jobs(self, booking_ids: list[str]) -> list[dict[str, Any]]:
        if not booking_ids:
            return []

        jobs_ref = self.client.collection("jobs")
        doc_refs = [jobs_ref.document(booking_id) for booking_id in booking_ids]
        rows: list[dict[str, Any]] = []

        chunk_size = 250
        for i in range(0, len(doc_refs), chunk_size):
            chunk = doc_refs[i : i + chunk_size]
            for snap in self.client.get_all(chunk):
                if not snap.exists:
                    continue
                payload = snap.to_dict() or {}
                payload.setdefault("id", snap.id)
                rows.append(payload)
        return rows

    def get_cached_insights(self, customer_id: str) -> dict[str, Any] | None:
        snap = self.client.collection(self.cache_collection).document(customer_id).get()
        return snap.to_dict() if snap.exists else None

    def save_insights(self, customer_id: str, payload: dict[str, Any]) -> None:
        self.client.collection(self.cache_collection).document(customer_id).set(payload, merge=True)

    def get_cached_insights_batch(self, customer_ids: list[str]) -> dict[str, dict[str, Any]]:
        if not customer_ids:
            return {}
        refs = [self.client.collection(self.cache_collection).document(cid) for cid in customer_ids]
        items: dict[str, dict[str, Any]] = {}

        chunk_size = 250
        for i in range(0, len(refs), chunk_size):
            chunk = refs[i : i + chunk_size]
            for snap in self.client.get_all(chunk):
                if snap.exists:
                    items[snap.id] = snap.to_dict() or {}
        return items

    def list_customers_scan(
        self,
        *,
        page_token: str | None,
        scan_limit: int,
    ) -> tuple[list[dict[str, Any]], str | None]:
        query = self.client.collection("customers").order_by("__name__")
        if page_token:
            token_snap = self.client.collection("customers").document(page_token).get()
            if token_snap.exists:
                query = query.start_after(token_snap)

        docs = list(query.limit(scan_limit).stream())
        rows = []
        for snap in docs:
            payload = snap.to_dict() or {}
            payload["id"] = snap.id
            rows.append(payload)

        next_token = docs[-1].id if len(docs) == scan_limit else None
        return rows, next_token


class BusinessMetricsBuilder:
    @staticmethod
    def _job_timestamp(job: dict[str, Any]) -> datetime | None:
        job_details = job.get("job_details", {})
        return (
            parse_datetime(job_details.get("job_start_timestamp"))
            or parse_datetime(job_details.get("created_at"))
            or parse_datetime(job.get("created_at"))
        )

    @staticmethod
    def _job_services(job: dict[str, Any]) -> list[str]:
        job_details = job.get("job_details", {})
        services = job_details.get("services_requested")
        if isinstance(services, list):
            return [str(s).strip() for s in services if str(s).strip()]
        if isinstance(services, str) and services.strip():
            return [services.strip()]

        booking_type = job.get("booking_type")
        if isinstance(booking_type, str) and booking_type.strip():
            return [booking_type.strip()]
        return ["Unknown"]

    @staticmethod
    def _job_status(job: dict[str, Any]) -> str:
        status = deep_get(job, "job_details", "status") or job.get("status") or "unknown"
        return str(status).strip().lower() if status else "unknown"

    @staticmethod
    def _job_payment_amount(job: dict[str, Any]) -> float:
        amount = (
            deep_get(job, "job_details", "cost_summary", "payment_info", "payment_amount")
            or deep_get(job, "job_details", "cost_summary", "final_amount_due_now")
            or deep_get(job, "job_details", "worker_cost", "total")
        )
        return to_float(amount)

    @staticmethod
    def _source(job: dict[str, Any]) -> str:
        source = deep_get(job, "client_info", "source")
        if isinstance(source, str) and source.strip():
            return source.strip()
        return "Unknown"

    def build(
        self,
        customer_id: str,
        customer_doc: dict[str, Any],
        members: list[dict[str, Any]],
        booking_ids: list[str],
        jobs: list[dict[str, Any]],
    ) -> dict[str, Any]:
        now = utc_now()
        profile = customer_doc.get("profile", {}) if isinstance(customer_doc.get("profile"), dict) else {}

        job_rows: list[dict[str, Any]] = []
        service_counter: Counter[str] = Counter()
        status_counter: Counter[str] = Counter()
        source_counter: Counter[str] = Counter()
        monthly_counter: Counter[str] = Counter()
        payment_amounts: list[float] = []

        for job in jobs:
            ts = self._job_timestamp(job)
            status = self._job_status(job)
            services = self._job_services(job)
            amount = self._job_payment_amount(job)
            source = self._source(job)

            if ts:
                monthly_counter[month_key(ts)] += 1

            status_counter[status] += 1
            source_counter[source] += 1
            for service in services:
                service_counter[service] += 1
            if amount > 0:
                payment_amounts.append(amount)

            job_rows.append(
                {
                    "id": job.get("id"),
                    "status": status,
                    "timestamp": ts,
                    "services": services,
                    "amount": amount,
                    "source": source,
                }
            )

        job_rows.sort(key=lambda item: item["timestamp"] or datetime.min.replace(tzinfo=timezone.utc))
        timestamps = [row["timestamp"] for row in job_rows if row["timestamp"]]

        first_booking_at = timestamps[0] if timestamps else None
        last_booking_at = timestamps[-1] if timestamps else None
        days_since_last = (now - last_booking_at).days if last_booking_at else None

        gaps = []
        for i in range(1, len(timestamps)):
            gaps.append((timestamps[i] - timestamps[i - 1]).days)
        avg_days_between = round(sum(gaps) / len(gaps), 2) if gaps else None

        cutoff_30 = now.timestamp() - 30 * 86400
        cutoff_90 = now.timestamp() - 90 * 86400
        cutoff_365 = now.timestamp() - 365 * 86400
        bookings_30 = sum(
            1 for ts in timestamps if ts and ts.timestamp() >= cutoff_30
        )
        bookings_90 = sum(
            1 for ts in timestamps if ts and ts.timestamp() >= cutoff_90
        )
        bookings_365 = sum(
            1 for ts in timestamps if ts and ts.timestamp() >= cutoff_365
        )

        total_bookings = len(job_rows)
        total_revenue = round(sum(payment_amounts), 2)
        avg_job_value = round(total_revenue / len(payment_amounts), 2) if payment_amounts else 0.0

        span_months = 1
        if first_booking_at and last_booking_at:
            span_months = max(
                1,
                (last_booking_at.year - first_booking_at.year) * 12
                + (last_booking_at.month - first_booking_at.month)
                + 1,
            )
        bookings_per_month = round(total_bookings / span_months, 2) if total_bookings else 0.0

        top_job_types = [
            {"name": name, "count": count}
            for name, count in service_counter.most_common(5)
        ]
        top_sources = [
            {"name": name, "count": count}
            for name, count in source_counter.most_common(5)
        ]

        metrics = {
            "customer_id": customer_id,
            "company_name": profile.get("company_name"),
            "bookings_total": total_bookings,
            "booking_ids_total": len(booking_ids),
            "booking_ids_with_jobs": total_bookings,
            "booking_ids_missing_jobs": max(0, len(booking_ids) - total_bookings),
            "status_breakdown": dict(status_counter),
            "top_job_types": top_job_types,
            "top_sources": top_sources,
            "bookings_last_30_days": bookings_30,
            "bookings_last_90_days": bookings_90,
            "bookings_last_365_days": bookings_365,
            "bookings_per_month": bookings_per_month,
            "last_booking_at": last_booking_at,
            "first_booking_at": first_booking_at,
            "days_since_last_booking": days_since_last,
            "avg_days_between_bookings": avg_days_between,
            "monthly_booking_trend": dict(sorted(monthly_counter.items())),
            "total_revenue_collected_estimate": total_revenue,
            "average_job_value_estimate": avg_job_value,
            "team_members_count": len(members),
        }

        data_version = self._build_data_version(booking_ids, job_rows)
        recommendations = self._recommend(metrics)

        return {
            "metrics": metrics,
            "data_version": data_version,
            "recommendations": recommendations,
        }

    @staticmethod
    def _build_data_version(booking_ids: list[str], job_rows: list[dict[str, Any]]) -> str:
        digest_payload = {
            "booking_ids": sorted(booking_ids),
            "jobs": [
                {
                    "id": row.get("id"),
                    "status": row.get("status"),
                    "timestamp": to_iso(row.get("timestamp")),
                }
                for row in sorted(job_rows, key=lambda item: str(item.get("id")))
            ],
        }
        raw = json.dumps(digest_payload, sort_keys=True)
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    @staticmethod
    def _recommend(metrics: dict[str, Any]) -> list[dict[str, Any]]:
        actions: list[dict[str, Any]] = []
        days_since_last = metrics.get("days_since_last_booking")
        bookings_30 = int(metrics.get("bookings_last_30_days") or 0)
        bookings_90 = int(metrics.get("bookings_last_90_days") or 0)
        top_types = metrics.get("top_job_types") or []

        if days_since_last is None:
            actions.append(
                {
                    "action": "Link historical bookings",
                    "reason": "No job timestamps were found from idempotency -> jobs linkage.",
                    "priority": "high",
                }
            )
        elif days_since_last >= 45:
            actions.append(
                {
                    "action": "Run reactivation outreach",
                    "reason": f"Last booking was {days_since_last} days ago.",
                    "priority": "high",
                }
            )
        elif days_since_last >= 21:
            actions.append(
                {
                    "action": "Send warm check-in campaign",
                    "reason": f"Last booking was {days_since_last} days ago; momentum may be softening.",
                    "priority": "medium",
                }
            )

        if bookings_90 > 0 and bookings_30 == 0:
            actions.append(
                {
                    "action": "Create 14-day follow-up sequence",
                    "reason": "No bookings in the last 30 days despite recent activity in last 90.",
                    "priority": "high",
                }
            )

        if top_types:
            top_type = top_types[0]
            top_share = top_type["count"] / max(1, int(metrics.get("bookings_total") or 1))
            if top_share >= 0.65:
                actions.append(
                    {
                        "action": "Pitch adjacent service bundles",
                        "reason": (
                            f"{top_type['name']} represents {round(top_share * 100)}% of bookings. "
                            "Concentration risk is high."
                        ),
                        "priority": "medium",
                    }
                )

        if not actions:
            actions.append(
                {
                    "action": "Maintain cadence with quarterly review",
                    "reason": "Activity looks steady; no critical risk signals detected.",
                    "priority": "low",
                }
            )

        priority_rank = {"high": 0, "medium": 1, "low": 2}
        actions.sort(key=lambda item: priority_rank.get(str(item.get("priority", "medium")).lower(), 3))
        return actions[:3]


class HealthScorer:
    @staticmethod
    def score(
        *,
        payment_on_file: bool,
        stripe_customer_id: str | None,
        metrics: dict[str, Any] | None,
        generated_at: Any,
    ) -> dict[str, Any]:
        metrics = metrics or {}
        points = 0
        factors: list[dict[str, Any]] = []
        flags: list[str] = []
        now = utc_now()

        if payment_on_file:
            points += 15
            factors.append({"name": "payment_on_file", "points": 15})
        else:
            flags.append("missing_payment_on_file")
            factors.append({"name": "payment_on_file", "points": 0})

        if stripe_customer_id:
            points += 10
            factors.append({"name": "stripe_customer_id", "points": 10})
        else:
            flags.append("missing_stripe_customer")
            factors.append({"name": "stripe_customer_id", "points": 0})

        days_since_last = metrics.get("days_since_last_booking")
        if days_since_last is None:
            points += 5
            flags.append("missing_booking_recency")
            factors.append({"name": "booking_recency", "points": 5})
        elif days_since_last <= 14:
            points += 35
            factors.append({"name": "booking_recency", "points": 35})
        elif days_since_last <= 30:
            points += 25
            factors.append({"name": "booking_recency", "points": 25})
        elif days_since_last <= 45:
            points += 15
            factors.append({"name": "booking_recency", "points": 15})
        elif days_since_last <= 90:
            points += 8
            flags.append("booking_recency_soft")
            factors.append({"name": "booking_recency", "points": 8})
        else:
            flags.append("booking_recency_stale")
            factors.append({"name": "booking_recency", "points": 0})

        bookings_90 = int(metrics.get("bookings_last_90_days") or 0)
        if bookings_90 >= 8:
            points += 25
            factors.append({"name": "booking_frequency_90d", "points": 25})
        elif bookings_90 >= 4:
            points += 18
            factors.append({"name": "booking_frequency_90d", "points": 18})
        elif bookings_90 >= 1:
            points += 10
            factors.append({"name": "booking_frequency_90d", "points": 10})
        else:
            flags.append("no_recent_bookings_90d")
            factors.append({"name": "booking_frequency_90d", "points": 0})

        generated_at_dt = parse_datetime(generated_at)
        if generated_at_dt:
            age_days = max(0, (now - generated_at_dt).days)
            if age_days <= 7:
                points += 15
                factors.append({"name": "insight_freshness", "points": 15})
            elif age_days <= 30:
                points += 10
                factors.append({"name": "insight_freshness", "points": 10})
            elif age_days <= 90:
                points += 5
                factors.append({"name": "insight_freshness", "points": 5})
            else:
                flags.append("insights_stale")
                factors.append({"name": "insight_freshness", "points": 0})
        else:
            flags.append("insights_missing")
            factors.append({"name": "insight_freshness", "points": 0})

        score = max(0, min(100, points))

        action_required = (
            "missing_payment_on_file" in flags
            or "missing_stripe_customer" in flags
            or "booking_recency_stale" in flags
            or "no_recent_bookings_90d" in flags
        )

        if action_required and score < 55:
            tier = "action_required"
        elif score >= 75:
            tier = "healthy"
        elif score >= 50:
            tier = "monitor"
        else:
            tier = "at_risk"

        return {
            "score": score,
            "tier": tier,
            "action_required": action_required,
            "flags": sorted(set(flags)),
            "factors": factors,
        }


class VertexCompanySummarizer:
    def __init__(self, project_id: str | None) -> None:
        self.project_id = project_id
        self.enabled = ENABLE_VERTEX and bool(project_id) and bool(vertexai) and bool(GenerativeModel)
        self.models: list[tuple[str, Any]] = []

        if not self.enabled:
            return

        try:
            vertexai.init(project=project_id, location=VERTEX_LOCATION)
        except Exception as exc:  # pragma: no cover - runtime/service availability
            LOGGER.warning("Vertex initialization failed: %s", exc)
            self.enabled = False
            return

        for model_name in [VERTEX_MODEL_PRIMARY, VERTEX_MODEL_FALLBACK, VERTEX_MODEL_FINAL_FALLBACK]:
            if not model_name:
                continue
            if any(existing_name == model_name for existing_name, _ in self.models):
                continue
            try:
                self.models.append((model_name, GenerativeModel(model_name)))
            except Exception as exc:  # pragma: no cover - runtime/service availability
                LOGGER.warning("Vertex model init failed for %s: %s", model_name, exc)

        if not self.models:
            self.enabled = False

    def summarize(
        self,
        customer_profile: dict[str, Any],
        metrics: dict[str, Any],
    ) -> dict[str, Any]:
        if not self.enabled or not self.models:
            return {
                "provider": "vertex",
                "model": VERTEX_MODEL_PRIMARY,
                "status": "disabled",
                "summary": "LLM generation is disabled or unavailable in this environment.",
                "confidence": "low",
            }

        web_evidence = self._collect_web_evidence(customer_profile)

        prompt_payload = {
            "company_name": customer_profile.get("company_name"),
            "business_address": customer_profile.get("business_address"),
            "contact_first_name": customer_profile.get("first_name"),
            "contact_last_name": customer_profile.get("last_name"),
            "metrics": {
                "bookings_total": metrics.get("bookings_total"),
                "top_job_types": metrics.get("top_job_types"),
                "bookings_per_month": metrics.get("bookings_per_month"),
                "days_since_last_booking": metrics.get("days_since_last_booking"),
                "top_sources": metrics.get("top_sources"),
            },
            "external_references": web_evidence[:8],
            "related_companies_seed": self._infer_related_entities(web_evidence, str(customer_profile.get("company_name") or "")),
            "schema_version": LLM_SNAPSHOT_SCHEMA_VERSION,
        }

        prompt = self._build_prompt(prompt_payload)
        generation_config = self._build_generation_config()
        raw_outputs: list[tuple[str, str]] = []
        last_error = None

        for model_name, model in self.models:
            try:
                response = model.generate_content(prompt, generation_config=generation_config)
                raw_text = (getattr(response, "text", "") or "").strip()
                if raw_text and raw_text.startswith("{") and not raw_text.endswith("}"):
                    repaired = self._repair_json_output(model=model, raw_text=raw_text, generation_config=generation_config)
                    if repaired:
                        raw_text = repaired
                raw_outputs.append((model_name, raw_text))
                parsed = extract_json(raw_text)
                if parsed:
                    return self._normalize_snapshot(
                        parsed=parsed,
                        metrics=metrics,
                        web_evidence=web_evidence,
                        model_name=model_name,
                        status="ok",
                    )
            except Exception as exc:  # pragma: no cover - runtime/service availability
                last_error = exc
                LOGGER.warning("Vertex summarize failed with %s: %s", model_name, exc)

        for model_name, raw_text in raw_outputs:
            parsed = extract_json(raw_text)
            if parsed:
                return self._normalize_snapshot(
                    parsed=parsed,
                    metrics=metrics,
                    web_evidence=web_evidence,
                    model_name=model_name,
                    status="ok",
                )

        if raw_outputs:
            model_name, raw_text = raw_outputs[-1]
            return {
                "provider": "vertex",
                "model": model_name,
                "status": "unparsed",
                "summary": raw_text[:4000],
                "evidence": web_evidence[:8],
                "recommended_next_steps": self._fallback_next_steps(metrics),
                "confidence": "low",
            }

        if last_error:
            return {
                "provider": "vertex",
                "model": VERTEX_MODEL_PRIMARY,
                "status": "error",
                "summary": f"LLM generation failed: {last_error}",
                "evidence": web_evidence[:8],
                "recommended_next_steps": self._fallback_next_steps(metrics),
                "confidence": "low",
            }
        return {
            "provider": "vertex",
            "model": VERTEX_MODEL_PRIMARY,
            "status": "error",
            "summary": "LLM generation returned no content.",
            "evidence": web_evidence[:8],
            "recommended_next_steps": self._fallback_next_steps(metrics),
            "confidence": "low",
        }

    @staticmethod
    def _build_generation_config() -> Any:
        if not GenerationConfig:
            return None
        try:
            return GenerationConfig(
                temperature=0.2,
                max_output_tokens=1500,
                top_p=0.9,
                response_mime_type="application/json",
            )
        except TypeError:
            return GenerationConfig(
                temperature=0.2,
                max_output_tokens=1500,
                top_p=0.9,
            )

    def _repair_json_output(self, *, model: Any, raw_text: str, generation_config: Any) -> str | None:
        repair_prompt = (
            "Fix this malformed JSON and return exactly one valid JSON object. "
            "Do not add commentary or markdown.\n"
            f"Malformed JSON:\n{raw_text}"
        )
        try:
            response = model.generate_content(repair_prompt, generation_config=generation_config)
            repaired = (getattr(response, "text", "") or "").strip()
            return repaired or None
        except Exception:
            return None

    @staticmethod
    def _build_prompt(prompt_payload: dict[str, Any]) -> str:
        return (
            "You are a senior go-to-market and revenue operator for a labor staffing company. "
            "Produce a concrete business snapshot using only provided metrics and references. "
            "Do not invent facts. If unknown, use 'Unknown'. "
            "Prefer practical insight over generic text. Keep this concise and useful to a sales operator. "
            "Do not repeat the same fact in multiple fields. "
            "Return JSON only with no markdown fences.\n"
            "Required JSON shape:\n"
            "{"
            '"company_overview":"...",'
            '"business_model":"...",'
            '"market_presence":"...",'
            '"momentum_summary":"...",'
            '"decision_maker_signal":"...",'
            '"how_galc_can_fit":"...",'
            '"related_companies":["..."],'
            '"operational_insights":["..."],'
            '"risks":["..."],'
            '"opportunities":["..."],'
            '"recommended_next_steps":["..."],'
            '"evidence":[{"source":"...","title":"...","url":"...","why_it_matters":"..."}],'
            '"confidence":"low|medium|high"'
            "}\n"
            "Constraints:\n"
            "- recommended_next_steps: max 3 concise actions.\n"
            "- related_companies: max 5 names.\n"
            "- Include at least 2 risks and 2 opportunities when possible.\n"
            "- Evidence URLs must be from the provided references list.\n"
            f"Payload: {json.dumps(prompt_payload, sort_keys=True)}"
        )

    @staticmethod
    def _coerce_text(value: Any, fallback: str = "Unknown") -> str:
        if value is None:
            return fallback
        text = str(value).strip()
        if not text:
            return fallback
        return text

    @staticmethod
    def _coerce_string_list(value: Any, max_items: int) -> list[str]:
        if not isinstance(value, list):
            return []
        items: list[str] = []
        for raw in value:
            text = str(raw).strip()
            if not text:
                continue
            items.append(text)
            if len(items) >= max_items:
                break
        return items

    @staticmethod
    def _normalize_evidence_items(value: Any) -> list[dict[str, str]]:
        if not isinstance(value, list):
            return []
        cleaned: list[dict[str, str]] = []
        seen_urls: set[str] = set()
        for raw in value:
            if not isinstance(raw, dict):
                continue
            url_value = str(raw.get("url") or "").strip()
            if not url_value or not url_value.startswith("http"):
                continue
            if url_value in seen_urls:
                continue
            seen_urls.add(url_value)
            cleaned.append(
                {
                    "source": str(raw.get("source") or urlparse(url_value).netloc.lower().replace("www.", "")).strip(),
                    "title": str(raw.get("title") or "Reference").strip()[:180],
                    "url": url_value,
                    "why_it_matters": str(raw.get("why_it_matters") or raw.get("snippet") or "").strip()[:300],
                }
            )
        return cleaned

    @staticmethod
    def _fallback_next_steps(metrics: dict[str, Any]) -> list[str]:
        actions: list[str] = []
        days = metrics.get("days_since_last_booking")
        bookings_90 = int(metrics.get("bookings_last_90_days") or 0)
        if days is not None and isinstance(days, int) and days > 30:
            actions.append("Launch a reactivation campaign for dormant accounts with bookings older than 30 days.")
        if bookings_90 == 0:
            actions.append("Create a 14-day outbound plan to restart booking activity and validate demand.")
        sources = metrics.get("top_sources") if isinstance(metrics.get("top_sources"), list) else []
        if sources:
            primary_source = str(sources[0].get("source") if isinstance(sources[0], dict) else "").strip()
            if primary_source:
                actions.append(f"Improve conversion playbook for the primary channel: {primary_source}.")
        if not actions:
            actions.append("Run account review and identify one cross-sell service per active customer.")
        return actions[:3]

    def _normalize_snapshot(
        self,
        *,
        parsed: dict[str, Any],
        metrics: dict[str, Any],
        web_evidence: list[dict[str, str]],
        model_name: str,
        status: str,
    ) -> dict[str, Any]:
        trusted_evidence = self._normalize_evidence_items(web_evidence)
        trusted_urls = {item["url"] for item in trusted_evidence}
        evidence = [
            item
            for item in self._normalize_evidence_items(parsed.get("evidence"))
            if item.get("url") in trusted_urls
        ]
        if not evidence:
            evidence = trusted_evidence

        recommended_next_steps = self._coerce_string_list(parsed.get("recommended_next_steps"), max_items=3)
        if not recommended_next_steps:
            recommended_next_steps = self._fallback_next_steps(metrics)

        confidence = str(parsed.get("confidence") or "medium").strip().lower()
        if confidence not in {"low", "medium", "high"}:
            confidence = "medium"

        return {
            "provider": "vertex",
            "model": model_name,
            "status": status,
            "schema_version": LLM_SNAPSHOT_SCHEMA_VERSION,
            "company_overview": self._coerce_text(parsed.get("company_overview")),
            "business_model_summary": self._coerce_text(parsed.get("business_model") or parsed.get("business_model_summary")),
            "estimated_company_size": self._coerce_text(parsed.get("estimated_company_size"), fallback="Not enough public data to estimate."),
            "scale_signals": self._coerce_text(parsed.get("market_presence") or parsed.get("scale_signals"), fallback="Limited public web signals."),
            "what_they_book": self._coerce_text(parsed.get("what_they_book")),
            "booking_momentum": self._coerce_text(parsed.get("momentum_summary") or parsed.get("booking_momentum")),
            "booking_momentum_analysis": self._coerce_text(parsed.get("booking_momentum_analysis"), fallback="Monitor monthly bookings and recent recency trend."),
            "product_market_fit_signals": self._coerce_text(parsed.get("product_market_fit_signals"), fallback="Use repeat bookings and referral channels as PMF signal."),
            "decision_maker_profile": self._coerce_text(parsed.get("decision_maker_signal") or parsed.get("decision_maker_profile")),
            "how_galc_can_fit": self._coerce_text(parsed.get("how_galc_can_fit"), fallback="Position GALC as overflow labor for loading, unloading, and event-based staffing when this company has peak demand."),
            "related_companies": self._coerce_text(
                ", ".join(self._coerce_string_list(parsed.get("related_companies"), max_items=5))
                if isinstance(parsed.get("related_companies"), list)
                else parsed.get("related_companies"),
                fallback="No confidently related companies found.",
            ),
            "related_companies_list": self._coerce_string_list(parsed.get("related_companies"), max_items=5),
            "online_reputation_summary": self._coerce_text(parsed.get("online_reputation_summary"), fallback="Limited reputation data in current sources."),
            "operational_insights": self._coerce_string_list(parsed.get("operational_insights"), max_items=4),
            "risks": self._coerce_string_list(parsed.get("risks"), max_items=4),
            "opportunities": self._coerce_string_list(parsed.get("opportunities"), max_items=4),
            "recommended_next_steps": recommended_next_steps,
            "evidence": evidence[:8],
            "confidence": confidence,
        }

    @staticmethod
    def _extract_state(address: str) -> str | None:
        if not isinstance(address, str):
            return None
        matches = re.findall(r"\b([A-Z]{2})\b", address.upper())
        if not matches:
            return None
        return matches[-1]

    @staticmethod
    def _clean_html(value: str) -> str:
        stripped = re.sub(r"<[^>]+>", " ", value or "")
        stripped = unescape(stripped)
        return re.sub(r"\s+", " ", stripped).strip()

    def _normalize_ddg_link(self, raw_url: str) -> str:
        decoded = unescape(raw_url or "").strip()
        parsed = urlparse(decoded)

        if "duckduckgo.com" in parsed.netloc and parsed.path.startswith("/l/"):
            params = parse_qs(parsed.query)
            redirect = params.get("uddg", [None])[0]
            if redirect:
                return unquote(redirect)
        if decoded.startswith("//"):
            return f"https:{decoded}"
        return decoded

    def _duckduckgo_search(self, query: str, max_results: int = 3) -> list[dict[str, str]]:
        url = "https://duckduckgo.com/html/"
        headers = {"User-Agent": "insights-service/1.0 (+cloud-run)"}
        try:
            response = requests.get(
                url,
                params={"q": query},
                headers=headers,
                timeout=10,
            )
            response.raise_for_status()
        except Exception as exc:
            LOGGER.warning("DuckDuckGo search failed for query '%s': %s", query, exc)
            return []

        html = response.text
        title_matches = list(
            re.finditer(
                r'<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>(.*?)</a>',
                html,
                flags=re.IGNORECASE | re.DOTALL,
            )
        )
        snippet_matches = re.findall(
            r'<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>(.*?)</a>',
            html,
            flags=re.IGNORECASE | re.DOTALL,
        )

        results: list[dict[str, str]] = []
        for idx, match in enumerate(title_matches[:max_results]):
            raw_link = match.group(1)
            title_html = match.group(2)
            url_value = self._normalize_ddg_link(raw_link)
            if not url_value.startswith("http"):
                continue
            results.append(
                {
                    "source": urlparse(url_value).netloc.lower().replace("www.", ""),
                    "title": self._clean_html(title_html)[:180],
                    "url": url_value,
                    "snippet": self._clean_html(snippet_matches[idx] if idx < len(snippet_matches) else "")[:180],
                }
            )
        return results

    def _reddit_search(self, query: str, max_results: int = 4) -> list[dict[str, str]]:
        url = "https://www.reddit.com/search.json"
        headers = {"User-Agent": "insights-service/1.0 (+cloud-run)"}
        try:
            response = requests.get(
                url,
                params={"q": query, "sort": "relevance", "limit": max_results, "type": "link"},
                headers=headers,
                timeout=10,
            )
            response.raise_for_status()
            payload = response.json()
        except Exception as exc:
            LOGGER.warning("Reddit search failed for query '%s': %s", query, exc)
            return []

        rows = deep_get(payload, "data", "children") or []
        results: list[dict[str, str]] = []
        for item in rows:
            data = item.get("data", {}) if isinstance(item, dict) else {}
            permalink = data.get("permalink")
            if not isinstance(permalink, str):
                continue
            results.append(
                {
                    "source": "reddit.com",
                    "title": str(data.get("title") or "")[:180],
                    "url": f"https://www.reddit.com{permalink}",
                    "snippet": str(data.get("selftext") or data.get("subreddit_name_prefixed") or "")[:320],
                }
            )
        return results

    def _collect_web_evidence(self, customer_profile: dict[str, Any]) -> list[dict[str, str]]:
        company = str(customer_profile.get("company_name") or "").strip()
        if not company:
            return []

        address = str(customer_profile.get("business_address") or "").strip()
        contact_first = str(customer_profile.get("first_name") or "").strip()
        contact_last = str(customer_profile.get("last_name") or "").strip()
        contact_name = " ".join(part for part in [contact_first, contact_last] if part).strip()
        email_domain = safe_domain_from_email(customer_profile.get("email"))
        state_code = self._extract_state(address) or ""
        locality_hint = f"{company} {state_code}".strip()

        seeded: list[dict[str, str]] = []
        if email_domain:
            seeded.append(
                {
                    "source": email_domain,
                    "title": f"{company} website domain",
                    "url": f"https://{email_domain}",
                    "snippet": "Derived from company email domain.",
                }
            )

        queries = [
            f'"{locality_hint}" official site',
            f'"{locality_hint}" site:google.com/maps',
            f'"{locality_hint}" site:bbb.org OR site:chamberofcommerce.com',
            f'"{locality_hint}" site:safer.fmcsa.dot.gov OR site:loadconnect.io',
            f'"{locality_hint}" usdot OR mc number',
            f'"{locality_hint}" reviews',
            f'"{locality_hint}" site:dnb.com OR site:zoominfo.com',
        ]
        if contact_name:
            queries.append(f'"{contact_name}" "{company}" site:linkedin.com/in OR site:dnb.com')

        results: list[dict[str, str]] = seeded[:]
        for query in queries[:6]:
            results.extend(self._duckduckgo_search(query, max_results=3))

        deduped: list[dict[str, str]] = []
        seen_urls: set[str] = set()
        for item in results:
            url_value = str(item.get("url") or "").strip()
            if not url_value or url_value in seen_urls:
                continue
            seen_urls.add(url_value)
            deduped.append(item)

        company_lower = company.lower()

        def evidence_rank(row: dict[str, str]) -> tuple[int, int, int]:
            source = str(row.get("source") or "")
            url_value = str(row.get("url") or "")
            text = f'{row.get("title", "")} {row.get("snippet", "")}'.lower()
            source_priority = 9
            if "yelp.com" in source:
                source_priority = 0
            elif "google.com" in source and "/maps" in url_value:
                source_priority = 1
            elif "bbb.org" in source:
                source_priority = 2
            elif "linkedin.com" in source:
                source_priority = 3
            elif "dnb.com" in source or "zoominfo.com" in source:
                source_priority = 4
            elif "safer.fmcsa.dot.gov" in source or "loadconnect.io" in source:
                source_priority = 5
            elif email_domain and email_domain in source:
                source_priority = 6

            has_company_match = 0 if company_lower in text else 1
            has_snippet = 0 if str(row.get("snippet") or "").strip() else 1
            return (source_priority, has_company_match, has_snippet)

        prioritized = sorted(
            deduped,
            key=evidence_rank,
        )
        top = prioritized[:8]
        enriched: list[dict[str, str]] = []
        for idx, row in enumerate(top):
            current = dict(row)
            if idx < 5:
                page_digest = self._fetch_page_digest(str(current.get("url") or ""))
                if page_digest:
                    title = str(page_digest.get("title") or "").strip()
                    snippet = str(page_digest.get("snippet") or "").strip()
                    if title:
                        current["title"] = title[:180]
                    if snippet:
                        current["snippet"] = snippet[:320]
            enriched.append(current)
        return enriched

    def _fetch_page_digest(self, url_value: str) -> dict[str, str] | None:
        if not isinstance(url_value, str) or not url_value.startswith("http"):
            return None
        try:
            response = requests.get(
                url_value,
                timeout=8,
                headers={"User-Agent": "insights-service/1.0 (+cloud-run)"},
                allow_redirects=True,
            )
            if response.status_code >= 400:
                return None
        except Exception:
            return None

        html = response.text or ""
        if not html:
            return None

        title_match = re.search(r"<title[^>]*>(.*?)</title>", html, flags=re.IGNORECASE | re.DOTALL)
        title = self._clean_html(title_match.group(1) if title_match else "")
        meta_match = re.search(
            r'<meta[^>]+name=["\']description["\'][^>]+content=["\'](.*?)["\']',
            html,
            flags=re.IGNORECASE | re.DOTALL,
        )
        meta_desc = self._clean_html(meta_match.group(1) if meta_match else "")
        p_match = re.search(r"<p[^>]*>(.*?)</p>", html, flags=re.IGNORECASE | re.DOTALL)
        first_p = self._clean_html(p_match.group(1) if p_match else "")
        snippet = " ".join(part for part in [meta_desc, first_p] if part).strip()
        if not title and not snippet:
            return None
        return {"title": title, "snippet": snippet}

    @staticmethod
    def _infer_related_entities(evidence: list[dict[str, str]], company_name: str) -> list[str]:
        if not evidence:
            return []
        source_text = " ".join(
            f'{row.get("title","")} {row.get("snippet","")}'
            for row in evidence
            if isinstance(row, dict)
        )
        patterns = [
            r"\b(?:Principal|President|Owner|Member|Director)\s+at\s+([A-Z][A-Za-z0-9&'().,\- ]{2,80})",
            r"\b(?:Company|Organization)\s*:\s*([A-Z][A-Za-z0-9&'().,\- ]{2,80})",
        ]
        candidates: list[str] = []
        for pattern in patterns:
            for match in re.findall(pattern, source_text, flags=re.IGNORECASE):
                value = re.sub(r"\s+", " ", str(match)).strip(" .,-")
                if len(value) < 4:
                    continue
                candidates.append(value)
        deduped: list[str] = []
        seen: set[str] = set()
        normalized_company = company_name.lower().strip()
        for name in candidates:
            key = name.lower()
            if key == normalized_company or normalized_company in key:
                continue
            if key in seen:
                continue
            seen.add(key)
            deduped.append(name)
            if len(deduped) >= 6:
                break
        return deduped


class InsightsService:
    def __init__(self) -> None:
        self.repo = FirestoreRepository(
            project_id=PROJECT_ID,
            database_id=FIRESTORE_DATABASE_ID,
            cache_collection=FIRESTORE_CACHE_COLLECTION,
        )
        self.metrics_builder = BusinessMetricsBuilder()
        self.llm = VertexCompanySummarizer(project_id=PROJECT_ID)

    @staticmethod
    def _build_list_item(
        customer_doc: dict[str, Any],
        cached_insight: dict[str, Any] | None,
    ) -> dict[str, Any]:
        profile = customer_doc.get("profile", {}) if isinstance(customer_doc.get("profile"), dict) else {}
        stripe = customer_doc.get("stripe", {}) if isinstance(customer_doc.get("stripe"), dict) else {}
        payment_on_file = bool(customer_doc.get("payment_on_file"))
        stripe_customer_id = stripe.get("customer_id") if isinstance(stripe.get("customer_id"), str) else None

        metrics = None
        generated_at = None
        if isinstance(cached_insight, dict):
            metrics = cached_insight.get("metrics") if isinstance(cached_insight.get("metrics"), dict) else None
            generated_at = cached_insight.get("generated_at")

        health = (
            cached_insight.get("health")
            if isinstance(cached_insight, dict) and isinstance(cached_insight.get("health"), dict)
            else HealthScorer.score(
                payment_on_file=payment_on_file,
                stripe_customer_id=stripe_customer_id,
                metrics=metrics,
                generated_at=generated_at,
            )
        )

        return {
            "id": customer_doc.get("id"),
            "company_name": profile.get("company_name") or "Unnamed Company",
            "email": profile.get("email"),
            "phone": profile.get("phone"),
            "business_address": profile.get("business_address"),
            "payment_on_file": payment_on_file,
            "has_stripe_customer": bool(stripe_customer_id),
            "stripe_last4": stripe.get("last4"),
            "created_at": customer_doc.get("created_at"),
            "updated_at": customer_doc.get("updated_at"),
            "profile_updated_at": profile.get("updated_at"),
            "insights_generated_at": generated_at,
            "metrics": metrics or {},
            "health": health,
        }

    @staticmethod
    def _matches_search(item: dict[str, Any], search: str) -> bool:
        if not search:
            return True
        haystack = " ".join(
            str(item.get(key) or "")
            for key in ["company_name", "email", "phone", "business_address", "id"]
        ).lower()
        return search in haystack

    @staticmethod
    def _sort_items(items: list[dict[str, Any]], rank_by: str, rank_order: str) -> list[dict[str, Any]]:
        reverse = rank_order != "asc"

        def get_key(item: dict[str, Any]) -> Any:
            metrics = item.get("metrics", {})
            health = item.get("health", {})
            if rank_by == "health_score":
                return int(health.get("score") or 0)
            if rank_by == "days_since_last_booking":
                val = metrics.get("days_since_last_booking")
                return 999999 if val is None else int(val)
            if rank_by == "bookings_last_90_days":
                return int(metrics.get("bookings_last_90_days") or 0)
            if rank_by == "bookings_total":
                return int(metrics.get("bookings_total") or 0)
            if rank_by == "created_at":
                return parse_datetime(item.get("created_at")) or datetime.min.replace(tzinfo=timezone.utc)
            if rank_by == "updated_at":
                return parse_datetime(item.get("updated_at")) or datetime.min.replace(tzinfo=timezone.utc)
            return str(item.get("company_name") or "").lower()

        return sorted(items, key=get_key, reverse=reverse)

    def list_businesses(
        self,
        *,
        search: str,
        rank_by: str,
        rank_order: str,
        action_required_only: bool,
        payment_filter: str,
        page_size: int,
        page_token: str | None,
        scan_limit: int,
    ) -> dict[str, Any]:
        customers, next_token = self.repo.list_customers_scan(page_token=page_token, scan_limit=scan_limit)
        customer_ids = [row["id"] for row in customers if row.get("id")]
        cached_map = self.repo.get_cached_insights_batch(customer_ids)

        items = [
            self._build_list_item(customer_doc=row, cached_insight=cached_map.get(row["id"]))
            for row in customers
            if row.get("id")
        ]

        normalized_search = search.lower().strip()
        filtered = [item for item in items if self._matches_search(item, normalized_search)]

        if action_required_only:
            filtered = [item for item in filtered if bool(deep_get(item, "health", "action_required"))]

        if payment_filter == "with":
            filtered = [item for item in filtered if item.get("payment_on_file")]
        elif payment_filter == "without":
            filtered = [item for item in filtered if not item.get("payment_on_file")]

        sorted_items = self._sort_items(filtered, rank_by=rank_by, rank_order=rank_order)
        page_items = sorted_items[:page_size]

        return {
            "items": page_items,
            "count": len(page_items),
            "scanned": len(customers),
            "next_page_token": next_token,
            "applied_filters": {
                "search": search,
                "rank_by": rank_by,
                "rank_order": rank_order,
                "action_required_only": action_required_only,
                "payment_filter": payment_filter,
            },
        }

    def get_or_build(self, customer_id: str, force_refresh: bool) -> tuple[dict[str, Any], str]:
        cached = self.repo.get_cached_insights(customer_id)
        if cached and not force_refresh:
            if not isinstance(cached.get("health"), dict):
                customer_doc = self.repo.get_customer(customer_id)
                if customer_doc:
                    stripe = customer_doc.get("stripe", {}) if isinstance(customer_doc.get("stripe"), dict) else {}
                    cached["health"] = HealthScorer.score(
                        payment_on_file=bool(customer_doc.get("payment_on_file")),
                        stripe_customer_id=stripe.get("customer_id") if isinstance(stripe.get("customer_id"), str) else None,
                        metrics=cached.get("metrics") if isinstance(cached.get("metrics"), dict) else None,
                        generated_at=cached.get("generated_at"),
                    )
                    self.repo.save_insights(customer_id, {"health": cached["health"]})
            return cached, "hit"

        customer_doc = self.repo.get_customer(customer_id)
        if not customer_doc:
            raise KeyError(f"Customer not found: {customer_id}")

        members = self.repo.get_members(customer_id)
        booking_ids = self.repo.get_booking_ids(customer_id)
        jobs = self.repo.get_jobs(booking_ids)

        result = self.metrics_builder.build(
            customer_id=customer_id,
            customer_doc=customer_doc,
            members=members,
            booking_ids=booking_ids,
            jobs=jobs,
        )

        profile = customer_doc.get("profile", {}) if isinstance(customer_doc.get("profile"), dict) else {}
        llm_summary = self.llm.summarize(customer_profile=profile, metrics=result["metrics"])
        stripe = customer_doc.get("stripe", {}) if isinstance(customer_doc.get("stripe"), dict) else {}
        health = HealthScorer.score(
            payment_on_file=bool(customer_doc.get("payment_on_file")),
            stripe_customer_id=stripe.get("customer_id") if isinstance(stripe.get("customer_id"), str) else None,
            metrics=result["metrics"],
            generated_at=utc_now(),
        )

        payload = {
            "status": "ready",
            "generated_at": utc_now(),
            "cache_strategy": "manual_refresh",
            "source": {
                "firestore_database_id": FIRESTORE_DATABASE_ID,
                "cache_collection": FIRESTORE_CACHE_COLLECTION,
                "vertex_location": VERTEX_LOCATION,
                "vertex_model": VERTEX_MODEL_PRIMARY,
                "vertex_model_fallback": VERTEX_MODEL_FALLBACK,
                "vertex_model_final_fallback": VERTEX_MODEL_FINAL_FALLBACK,
            },
            "customer": {
                "id": customer_id,
                "created_at": customer_doc.get("created_at"),
                "updated_at": customer_doc.get("updated_at"),
                "payment_on_file": customer_doc.get("payment_on_file"),
                "profile": {
                    "company_name": profile.get("company_name"),
                    "business_address": profile.get("business_address"),
                    "email": profile.get("email"),
                    "first_name": profile.get("first_name"),
                    "last_name": profile.get("last_name"),
                    "phone": profile.get("phone"),
                    "updated_at": profile.get("updated_at"),
                },
            },
            "members": [
                {
                    "id": m.get("id"),
                    "display_name": m.get("display_name"),
                    "email": m.get("email"),
                    "role": m.get("role"),
                    "joined_at": m.get("joined_at"),
                    "updated_at": m.get("updated_at"),
                }
                for m in members
            ],
            "metrics": result["metrics"],
            "recommendations": result["recommendations"],
            "llm_company_snapshot": llm_summary,
            "llm_schema_version": LLM_SNAPSHOT_SCHEMA_VERSION,
            "health": health,
            "data_version": result["data_version"],
        }

        self.repo.save_insights(customer_id, payload)
        return payload, "miss"


SERVICE: InsightsService | None = None
SERVICE_INIT_ERROR: str | None = None


def get_service() -> InsightsService:
    global SERVICE
    global SERVICE_INIT_ERROR

    if SERVICE:
        return SERVICE

    if SERVICE_INIT_ERROR:
        raise RuntimeError(SERVICE_INIT_ERROR)

    try:
        SERVICE = InsightsService()
        return SERVICE
    except Exception as exc:
        SERVICE_INIT_ERROR = f"Failed to initialize service clients: {exc}"
        raise RuntimeError(SERVICE_INIT_ERROR) from exc


@app.get("/")
def root() -> str:
    return "Insights service is running."


@app.get("/healthz")
def healthz():
    service_state = "ready"
    if SERVICE_INIT_ERROR:
        service_state = "error"
    elif SERVICE is None:
        service_state = "lazy_not_initialized"

    return jsonify(
        {
            "ok": True,
            "firestore_database_id": FIRESTORE_DATABASE_ID,
            "cache_collection": FIRESTORE_CACHE_COLLECTION,
            "vertex_model": VERTEX_MODEL_PRIMARY,
            "vertex_model_fallback": VERTEX_MODEL_FALLBACK,
            "vertex_model_final_fallback": VERTEX_MODEL_FINAL_FALLBACK,
            "service_state": service_state,
        }
    )


@app.get("/v1/businesses")
def list_businesses():
    rank_by = (request.args.get("rankBy") or "health_score").strip()
    if rank_by not in {
        "health_score",
        "days_since_last_booking",
        "bookings_last_90_days",
        "bookings_total",
        "company_name",
        "created_at",
        "updated_at",
    }:
        rank_by = "health_score"

    rank_order = (request.args.get("rankOrder") or "desc").strip().lower()
    if rank_order not in {"asc", "desc"}:
        rank_order = "desc"

    payment_filter = (request.args.get("paymentFilter") or "all").strip().lower()
    if payment_filter not in {"all", "with", "without"}:
        payment_filter = "all"

    action_required_only = bool_query_arg("actionRequiredOnly", default=False)
    page_size = int_query_arg("pageSize", default=50, minimum=1, maximum=200)
    scan_limit = int_query_arg("scanLimit", default=300, minimum=25, maximum=1000)
    search = (request.args.get("search") or "").strip()
    page_token = (request.args.get("pageToken") or "").strip() or None

    try:
        service = get_service()
        payload = service.list_businesses(
            search=search,
            rank_by=rank_by,
            rank_order=rank_order,
            action_required_only=action_required_only,
            payment_filter=payment_filter,
            page_size=page_size,
            page_token=page_token,
            scan_limit=scan_limit,
        )
        return jsonify({"ok": True, **json_ready(payload)})
    except GoogleAPIError as exc:
        LOGGER.exception("Firestore API error")
        return jsonify({"ok": False, "error": f"Firestore error: {exc}"}), 502
    except Exception as exc:
        LOGGER.exception("Unhandled error")
        return jsonify({"ok": False, "error": f"Unhandled error: {exc}"}), 500


@app.get("/v1/businesses/<customer_id>/insights")
def get_business_insights(customer_id: str):
    force_refresh = bool_query_arg("forceRefresh", default=False) or bool_query_arg("rerun", default=False)
    try:
        service = get_service()
        payload, cache = service.get_or_build(customer_id=customer_id, force_refresh=force_refresh)
        return jsonify({"ok": True, "cache": cache, "insights": json_ready(payload)})
    except KeyError as exc:
        return jsonify({"ok": False, "error": str(exc)}), 404
    except GoogleAPIError as exc:
        LOGGER.exception("Firestore API error")
        return jsonify({"ok": False, "error": f"Firestore error: {exc}"}), 502
    except Exception as exc:
        LOGGER.exception("Unhandled error")
        return jsonify({"ok": False, "error": f"Unhandled error: {exc}"}), 500


@app.get("/v1/businesses/<customer_id>/metrics")
def get_business_metrics(customer_id: str):
    force_refresh = bool_query_arg("forceRefresh", default=False) or bool_query_arg("rerun", default=False)
    try:
        service = get_service()
        payload, cache = service.get_or_build(customer_id=customer_id, force_refresh=force_refresh)
        return jsonify(
            {
                "ok": True,
                "cache": cache,
                "data_version": payload.get("data_version"),
                "metrics": json_ready(payload.get("metrics")),
                "recommendations": json_ready(payload.get("recommendations")),
            }
        )
    except KeyError as exc:
        return jsonify({"ok": False, "error": str(exc)}), 404
    except GoogleAPIError as exc:
        LOGGER.exception("Firestore API error")
        return jsonify({"ok": False, "error": f"Firestore error: {exc}"}), 502
    except Exception as exc:
        LOGGER.exception("Unhandled error")
        return jsonify({"ok": False, "error": f"Unhandled error: {exc}"}), 500


@app.post("/v1/businesses/<customer_id>/insights/refresh")
def refresh_business_insights(customer_id: str):
    try:
        service = get_service()
        payload, _ = service.get_or_build(customer_id=customer_id, force_refresh=True)
        return jsonify({"ok": True, "cache": "refresh", "insights": json_ready(payload)})
    except KeyError as exc:
        return jsonify({"ok": False, "error": str(exc)}), 404
    except GoogleAPIError as exc:
        LOGGER.exception("Firestore API error")
        return jsonify({"ok": False, "error": f"Firestore error: {exc}"}), 502
    except Exception as exc:
        LOGGER.exception("Unhandled error")
        return jsonify({"ok": False, "error": f"Unhandled error: {exc}"}), 500
