# PR Review Rules — Optimization & Machine Learning Models

Synthesized from reviews and operational postmortems across `deliveryhero/central-dynamic-pricing-model`, `deliveryhero/logistics-dynamic-pricing-optimization`, and `deliveryhero/logistics-dynamic-pricing-optimization-dashboard`.

---

## 1. Solver Timeout & Instant Baseline Fallback (`OPT-001`)
- **Explicit Solver Timeouts:** Mathematical solvers (linear programming, fee optimization networks) must enforce an explicit execution timeout (`timeout <= 30s`). If solver computation exceeds the threshold or fails to converge, the service must immediately return the static baseline fee schedule without blocking downstream consumers.

## 2. Division-by-Zero & NaN Boundary Clamping (`OPT-002`)
- **Mathematical Boundary Protection:** Price sensitivity curves, conversion-rate gradients, and elasticity slope calculations must explicitly guard against division-by-zero (`delta == 0` or empty order sample buckets). All model outputs must be clamped to safe operational limits before broadcasting: `0.0 <= surcharge_multiplier <= 3.0`.

## 3. Celery & Worker Memory Recycling (`OPT-003`)
- **Process Memory Leaks:** Celery background workers executing batch optimization runs must configure `--max-tasks-per-child=100` (or `max_memory_per_child`). Python processes accumulating large NumPy/Pandas matrices in memory must be recycled periodically to avoid EKS node-level out-of-memory terminations.

## 4. Deterministic Random Seeds for Evaluation (`OPT-004`)
- **Reproducible Experiments:** All simulation notebooks, Multi-Armed Bandit (MAB) parameter trainers, and backtesting pipelines must set an explicit random seed (`torch.manual_seed(42)`, `np.random.seed(42)`) to ensure experiments and historical simulations are deterministic and reproducible.

## 5. Strict Protobuf Compatibility on Order Share Messages (`OPT-005`)
- **Wire Contract Immutability:** Messages published to the `order_share` Kafka topic must preserve backwards compatibility. Never re-order, re-type, or re-assign existing Protobuf field tag numbers. Adding new properties must always use optional types with default fallbacks.
