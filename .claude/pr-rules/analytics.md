# PR Review Rules — Analytics, Kafka Pipelines & BigQuery

Synthesized from reviews and data pipeline postmortems across `deliveryhero/logistics-dynamic-pricing-analytics`.

---

## 1. Dead-Letter Queue (DLQ) on Malformed Log Payloads (`DATA-001`)
- **Pipeline Failure Isolation:** High-throughput Kafka Streams pipelines joining checkout orders with pricing business logs must route unparseable, malformed, or corrupted JSON payloads to an S3/SQS dead-letter queue. Never allow an unhandled parsing exception to halt or crash the Kafka consumer stream.

## 2. RocksDB State Store Persistence & Checkpoints (`DATA-002`)
- **Persistent Aggregations:** Stateful Kafka Streams window aggregations (such as 24-hour order rate aggregations or vendor moving averages) must store RocksDB state on a mounted persistent volume (`volumeClaimTemplates`) with periodic checkpointing. Storing state on ephemeral container storage causes multi-hour re-balancing rebuilds on pod restarts.

## 3. BigQuery Streaming Insert Quotas & Exponential Retries (`DATA-003`)
- **Backoff on Quota Exceeded:** BigQuery table insertion clients must handle `403 QuotaExceeded` and `503 ServiceUnavailable` with exponential backoff and jittered retry configurations (`java.time.Duration`). Never drop unwritten pricing business logs during BigQuery regional slot throttling.

## 4. Exact S3 Precomputed Dataset Path Parity (`DATA-004`)
- **Zero-DB S3 Contract Sync:** Batch jobs exporting compiled pricing datasets to AWS S3 must strictly conform to the runtime dataset loader contract (preventing Woowa Korea incident `#3838`). S3 export bucket prefixes, gzip compression formats, and hash manifests must match the runtime parser contract identically.
