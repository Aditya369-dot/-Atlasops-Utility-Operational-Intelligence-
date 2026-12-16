# AtlasOps Product Requirements

## 1. Customer

The customer is a fictional general contractor running several construction job sites, with projects and their budgets, change orders, subcontractors, scope packages and equipment, work orders, field crews, materials, inspections, site incidents and delays, and job costs. AtlasOps is a clean-room portfolio project; the contractor and all associated job sites and data are synthetic.

## 2. Users

- Project controls analysts who investigate work-order cost performance and risk.
- Site superintendents who review findings and rework.
- Project managers who monitor cost, labor, schedule, and risk outcomes.
- Authorized approvers who accept or reject simulated high-impact actions.

## 3. Current Workflow

1. An analyst identifies a potentially high-cost or delayed work order from a report.
2. The analyst manually gathers scope, equipment, labor, material, inspection, site-incident, and cost records from disconnected systems.
3. The analyst reviews structured records and unstructured notes for likely causes.
4. The analyst summarizes findings and recommends follow-up work.
5. A superintendent reviews the recommendation outside the investigation workflow.

## 4. Pain Points

- Investigations require repeated searches across disconnected sources.
- Relevant notes, cost changes, labor usage, and material events are difficult to correlate.
- Risk is detected late, after costs or delays have accumulated.
- Findings may be inconsistent, weakly sourced, or difficult to audit.
- Corrective actions and their operational impact are not tracked consistently.

## 5. Product Goal

AtlasOps should eventually detect risky work orders, investigate likely causes using necessary structured and unstructured context, recommend corrective actions, require human approval for high-impact actions, and measure resulting operational impact.

## 6. Initial Use Case

**Investigate work orders at risk of significant cost overrun.**

For synthetic work orders flagged by fictional cost-risk criteria, AtlasOps will assemble the minimum relevant context, identify likely cost-overrun drivers, cite supporting records, describe uncertainty, and recommend reviewable corrective actions. It will not execute high-impact actions.

## 7. Functional Requirements

- Accept a synthetic work-order identifier or a synthetic cost-risk alert as the investigation trigger.
- Retrieve only relevant synthetic work-order, scope, equipment, labor, crew, material, inspection, site-incident, cost, and note data.
- Select the appropriate retrieval or analysis tools for the investigation.
- Compare estimated, committed, and actual fictional costs and identify material variances.
- Identify likely overrun drivers, supporting evidence, conflicting evidence, and missing information.
- Produce a concise, source-grounded investigation summary with traceable citations to synthetic records.
- Recommend corrective actions with expected benefit, risk, and confidence.
- Require explicit human approval before any simulated high-impact operational action.
- Record investigation inputs, tool calls, evidence, recommendations, approvals, and outcomes for audit and evaluation.
- Track whether approved recommendations produce measurable synthetic operational impact.

## 8. Non-Functional Requirements

- Use a simple, independently deployable architecture with low operating cost.
- Minimize AI and API token usage by retrieving only context necessary for each investigation.
- Provide reproducible evaluations against versioned synthetic datasets.
- Protect secrets through environment-based configuration and exclude them from source control.
- Provide traceable outputs that distinguish evidence, inference, uncertainty, and missing data.
- Degrade safely when data or AI services are unavailable; never imply that an unperformed action occurred.
- Support Palantir only as a future optional provider or integration, with no core dependency on it.
- Target responsive interactive use while allowing slower analysis to report progress or time out safely.

## 9. Success Metrics

Initial targets on a versioned synthetic evaluation set:

- Reduce median investigation time by at least 60% versus the documented fictional manual baseline.
- Achieve at least 90% tool selection accuracy for required investigation steps.
- Achieve at least a 95% grounded answer rate, with material claims supported by retrieved synthetic evidence.
- Keep the material hallucination rate below 2%.
- Use no more than 3,000 average AI input and output tokens per completed investigation, with a stretch goal of 2,000.
- Keep average AI and external API cost below $0.05 per completed investigation; cost should eventually be measurable by model version and investigation type.
- Keep p95 API latency below 2 seconds for non-AI endpoints and below 15 seconds for a completed AI investigation response.
- Capture an explicit approval decision for 100% of proposed simulated high-impact actions.

## 10. Constraints

- All current and future project data must be synthetic.
- No current or former employer data, schemas, code, screenshots, internal business logic, confidential workflows, or proprietary logic may be used.
- No real customer information may be used.
- AtlasOps must be deployable independently of Palantir.
- Palantir may be added later only as an optional provider or integration.
- Architecture and operations should remain simple and low cost.
- Retrieval must minimize unnecessary context and AI/API token usage.
- A human must approve every simulated high-impact operational action before it proceeds.

## 11. Out of Scope for V1

- Autonomous execution of operational actions.
- Investigation of delay, labor, safety, incident, or other risk categories except where they provide evidence for a cost-overrun investigation.
- Production integrations with contractor, employer, customer, ERP, asset-management, scheduling, or field systems.
- Palantir-specific deployment or required Palantir services.
- Real-time control of assets, dispatch, crew scheduling, purchasing, or inventory.
- Use of real operational or customer data.
- Predictive equipment maintenance, broad portfolio optimization, and automated model retraining.
