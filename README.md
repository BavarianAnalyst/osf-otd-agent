# OTD Deep Analyzer Agent

An [OpenShopFloor](https://github.com/BavarianAnalyst/openshopfloor) agent for multi-agent On-Time Delivery optimization.

## What it does

4 specialists analyze delivery performance from different angles, followed by a moderated discussion and synthesis:

- **Delivery Specialist** — OTD rates, delay patterns, customer impact
- **Capacity Specialist** — Bottleneck identification, load balancing
- **Material Specialist** — Supply chain risks, stock-out correlation
- **Quality Specialist** — Quality-related delivery delays

## Usage

Deploy via the OpenShopFloor Marketplace or run locally:

```yaml
name: OTD Deep Analyzer
entry: src/main.ts
timeout: 300
```

## License

AGPL-3.0 — see [LICENSE](LICENSE)
