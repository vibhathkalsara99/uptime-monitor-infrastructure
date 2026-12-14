---
id: ADR-006-ssrf-protection-and-pinned-ip-probing
title: "ADR-006: SSRF Protection & Pinned-IP HTTP Probing"
sidebar_position: 7
---

# ADR-006: SSRF Protection & Pinned-IP HTTP Probing

## Status
Accepted (Phase 2)

## Context
A server uptime monitor fetches user-supplied URLs and delivers user-supplied webhooks. Using global `fetch()` with only `http:`/`https:` protocol checks exposes the platform to Server-Side Request Forgery (SSRF): attackers can target `127.0.0.1`, private VPC addresses (`10.0.0.0/8`, `192.168.0.0/16`), cloud instance metadata (`169.254.169.254`, `fd00:ec2::254`), open redirects to internal targets, or DNS rebinding attacks (TOCTOU between DNS validation and socket connect).

## Decision
1. **Unified SSRF Policy (`ipClassifier.ts` + `urlPolicy.ts`):** Enforced at API create/update (`url` and `webhookUrl`), immediately before every worker HTTP probe and redirect hop, and immediately before every webhook `POST`.
2. **Strict IPv4/IPv6 CIDR Blocking:** Blocks loopback, RFC1918/ULA private, link-local, CGNAT, multicast, unspecified, documentation, benchmark, reserved, broadcast, IPv4-mapped IPv6 (`::ffff:0:0/96`), NAT64, 6to4 private targets, and cloud metadata endpoints. Cloud metadata is unconditionally blocked even when local dev enables `SSRF_ALLOW_PRIVATE_TARGETS=true` (which itself fails fast if enabled in `production`).
3. **Node Native `http`/`https` with Pinned-IP Custom `lookup` (`httpProbe.ts`):** After `validateAndResolveTarget()` validates all DNS records, the probe passes a custom `lookup` callback returning the exact validated `(resolvedAddress, family)` so the TCP socket never performs a second DNS lookup (eliminating DNS rebinding while preserving `Host` headers and HTTPS TLS SNI).
4. **Manual Redirect Re-validation & Bounded Reads:** Redirects (`301/302/303/307/308`) are followed manually up to `PROBE_MAX_REDIRECTS`, re-running full SSRF validation on every hop and stripping sensitive headers across origins; response bodies are capped at `PROBE_MAX_RESPONSE_BYTES`.

## Defense in Depth (Later AWS Phases)
Application-level SSRF protection is necessary but not sufficient alone. In AWS deployment phases (Phases 6, 8, and 11), NexPulse will pair this with:
- **EC2 IMDSv2 required + `HttpPutResponseHopLimit=1`** (or IMDS disabled where unused).
- **VPC Security Group & NACL egress restrictions** blocking outbound traffic from the worker to private VPC CIDRs except explicit MongoDB/SQS ports.

## Consequences
- **Positive:** Eliminates SSRF, redirect bypass, DNS rebinding, and oversized-response DoS with zero additional runtime npm dependencies.
- **Trade-off:** Monitoring `localhost` targets during local development requires explicitly opting in via non-production `SSRF_ALLOW_PRIVATE_TARGETS=true` and `SSRF_ALLOWED_PORTS`.

