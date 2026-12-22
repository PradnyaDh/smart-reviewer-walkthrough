# PR Review Rules — Infrastructure, Kubernetes & Observability

Synthesized from cluster incident postmortems (e.g. EU-0 Envoy blackout `#106464`, Hungerstation latency surges) and code reviews across `deliveryhero/logistics-kubernetes` and `deliveryhero/logistics-alerts`.

---

## 1. Prometheus Metric Label Cardinality Banning (`INFRA-001`)
- **No Dynamic Identifiers in Labels:** Never introduce dynamic identifiers (`order_id`, `customer_id`, `vendor_id`, unbounded URL paths, or request payloads) into Prometheus alert rule labels, alert summaries, or query aggregations. High-cardinality metrics exhaust Thanos/Prometheus memory and trigger scraper OOM crashes across the monitoring cluster.

## 2. Explicit DaemonSet Memory Headroom & GOMEMLIMIT (`INFRA-002`)
- **Guaranteed Node Headroom:** DaemonSet containers running on EKS nodes (such as OpenTelemetry Collector or Fluent Bit) must define explicit `resources.limits.memory` and matching runtime limits (e.g. `GOMEMLIMIT=1500MiB`). Unbounded memory consumption starves ingress nodes and causes node-level eviction cascades, preventing Envoy and checkout pods from rescheduling (preventing EU-0 incident `#106464`).

## 3. Alert Flapping Suppression & Duration Windows (`INFRA-003`)
- **Mandatory Evaluation Windows:** All non-critical (Sev-3 / Warning) Prometheus alerting rules must specify a minimum `for: 5m` (or `10m`) evaluation window. Never trigger alerts on instantaneous single-scrape spikes (`for: 0m`) to prevent alert flapping and on-call notification fatigue.

## 4. Ingress & Critical Service PodDisruptionBudgets (`INFRA-004`)
- **Disruption Availability Minimums:** Ingress proxies (Envoy, Contour) and Tier-1 checkout microservices must define a `PodDisruptionBudget` (`minAvailable: 50%` or `maxUnavailable: 1`). Cluster rolling node upgrades or automated Karpenter node drains must never terminate all running ingress pods simultaneously.

## 5. Cell-Based & Multi-Region Tag Consistency (`INFRA-005`)
- **Multi-Tenant Alert Routing:** When configuring Prometheus alerts or Helm templates across regional cells (e.g. EU-West, AP, South Korea), ensure entity/cell selectors (`dh_country`, `global_entity_id`, `cluster_name`) match exact telemetry tags. Bypassing country filters causes alert storms across un-isolated staging environments.
