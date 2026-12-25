# AWS Production Deployment Readiness

BookMySeat AI v2 is structured for clean deployment on AWS:
- **Compute**: AWS ECS Fargate (see `ecs-task-definition.json`) running `backend`, `ai-service`, and `frontend` behind an Application Load Balancer (sticky-free stateless JWT + WebSocket support).
- **Database**: Amazon RDS for PostgreSQL 16 with `pgvector` extension enabled (`infra/postgres/init-pgvector.sql`).
- **Cache & Distributed Locks**: Amazon ElastiCache for Redis 7.x (`REDIS_HOST`, `REDIS_PORT`).
- **Event Streaming**: Amazon MSK (Managed Streaming for Apache Kafka) configured via `KAFKA_BOOTSTRAP_SERVERS`.
- **Secrets**: AWS Secrets Manager for `JWT_SECRET`, `QR_SECRET`, `RAZORPAY_KEY_SECRET`, and DB credentials.
- **Observability**: OpenTelemetry Collector exporting traces/metrics to CloudWatch/X-Ray or Managed Prometheus + Amazon Managed Grafana.
- **Container Registry**: Push images from `backend/Dockerfile`, `ai-service/Dockerfile`, and `frontend/Dockerfile` to Amazon ECR.
