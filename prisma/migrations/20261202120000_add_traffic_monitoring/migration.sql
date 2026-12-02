CREATE TYPE "TrafficRouteGroup" AS ENUM ('APPLICATIONS', 'AUTHENTICATION', 'DASHBOARD', 'LIFECYCLE');

CREATE TABLE "traffic_minutes" (
    "bucket_start" TIMESTAMPTZ(3) NOT NULL,
    "route_group" "TrafficRouteGroup" NOT NULL,
    "requests" INTEGER NOT NULL,
    "server_errors" INTEGER NOT NULL,
    "rate_limited" INTEGER NOT NULL,
    "latency_counts" INTEGER[] NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "traffic_minutes_pkey" PRIMARY KEY ("bucket_start", "route_group"),
    CONSTRAINT "traffic_minutes_counts_check" CHECK (
        "requests" > 0 AND "server_errors" >= 0 AND "rate_limited" >= 0
        AND "server_errors" + "rate_limited" <= "requests"
        AND cardinality("latency_counts") = 12
    )
);

CREATE INDEX "traffic_minutes_updated_at_idx" ON "traffic_minutes"("updated_at");
