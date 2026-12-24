# What we deliberately left out

One customer creates an order, cancels it and retries after a restart. PostgreSQL owns the order, idempotency key, history and session state. The API can restart without rebuilding that state from process memory.

| Omission | Why this workflow can do without it | When to revisit |
| --- | --- | --- |
| Redis | Database uniqueness resolves duplicate creation. | Shared rate limits across replicas. |
| Queue and workers | Status and audit writes commit together. | External payment or email delivery needs durable retries. |
| Microservices and Kubernetes | One API owns the transaction. | Independent workloads need separate scaling. |
| Extra replicas and regions | The assessment accepts a brief interruption. | Availability targets rule out measured downtime. |
| Monitoring stack and custom UI | Railway logs, two HTTP probes and Swagger support this drill. | Continuous alerting or customer-facing workflows become necessary. |

The observed interruption is a cost of this design. The local database restart and hosted API restart both reused persistent storage. Neither demonstrates recovery from lost data. A separate backup restoration drill would be needed.
