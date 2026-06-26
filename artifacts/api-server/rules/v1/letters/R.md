---
letter: R
name: Ransomware
---
# Ransomware (R) — Applicability

Applies to components that:
- Are datastores (`kind: datastore`)
- Are servers or processes that store or process files
- Lack explicit encryption-at-rest
- Are reachable from the network (have inbound dataflows crossing a trust boundary)

A ransomware threat is NOT applicable to stateless components (pure API gateways, load balancers)
with no persistent storage, or to read-only external entities.
