# PR Review Rules — Vendor Portal Proxy & Benefit Capping

Synthesized from reviews and cross-team integration postmortems across `deliveryhero/logistics-dynamic-pricing-vp-proxy` and `deliveryhero/logistics-dynamic-pricing-benefit-capping`.

---

## 1. Local STS Sidecar Token Caching with Jitter (`PROXY-001`)
- **Avoid Token Expiration Storms:** All authentication calls to AWS IAM / STS sidecars must cache bearer tokens in memory with a jittered expiration window (`cache_ttl = token_expiry - (60s ± 15s)`). Uncached or unjittered token lookups cause synchronized 401 storms and downstream latency spikes under high dinner traffic.

## 2. S3 Zero-DB Resilient Fallback (`PROXY-002`)
- **Independent Failure Domain:** The `vp-proxy` microservice must maintain a local in-memory snapshot of resolved Vendor Portal MOV and Delivery Fee rules. If AWS S3 or the primary pricing database is temporarily unreachable, the proxy must continue serving the last known valid ruleset rather than failing checkout calls.

## 3. Idempotent Benefit Capping Deductions (`PROXY-003`)
- **Idempotency on Network Retries:** Promotional quota deductions and subscription discount counters must be strictly idempotent using unique `order_id` deduplication keys. Network retries from customer checkout apps must never double-count customer usage against benefit ceilings.

## 4. Zero Negative Quota Invariant (`PROXY-004`)
- **Non-Negative Promotional Balances:** Benefit capping evaluators must assert that remaining promotional allowance satisfies `allowance >= 0`. When a customer exhausts their campaign quota, the discount must clamp to `0.0` immediately without bleeding negative charges into downstream cart dispatchers.
