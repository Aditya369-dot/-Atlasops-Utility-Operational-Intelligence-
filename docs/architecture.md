# AtlasOps V1 Architecture

## 1. Architecture Goals

- Support the V1 use case: investigating synthetic work orders at risk of significant cost overrun.
- Keep the application simple, low-cost, independently deployable, and useful without an LLM.
- Preserve clear boundaries between presentation, application logic, data access, ML scoring, and AI synthesis.
- Keep domain concepts and core business logic vendor-neutral.
- Use only synthetic data and clean-room designs.

## 2. High-Level Architecture

```text
+-------------------------------+
| Next.js / React / TypeScript  |
| Tailwind CSS frontend         |
+---------------+---------------+
                | HTTPS / JSON
                v
+-------------------------------+
| FastAPI application boundary  |
| Pydantic API contracts        |
| Services and domain logic     |
+--------+-------------+--------+
         |             |
         v             v
+----------------+  +----------------------+
| Repositories   |  | ML risk scoring      |
| SQLAlchemy     |  | scikit-learn         |
+-------+--------+  +----------------------+
        |
        v
+-------------------------------+
| PostgreSQL source of truth    |
| Synthetic operational data    |
+-------------------------------+

Optional later, behind abstractions:
  FastAPI services --> AI provider --> OpenAI Responses API
  Repositories     --> MCP / Palantir / enterprise adapters
```

The frontend communicates only with FastAPI. FastAPI is the application API boundary and coordinates deterministic services, repositories, ML scoring, and optional AI capabilities.

## 3. Frontend Responsibilities

- Present cost-overrun risk, investigation evidence, recommendations, uncertainty, and approval state.
- Collect user investigation requests and human approval decisions.
- Communicate only with FastAPI; never connect directly to PostgreSQL or external AI providers.
- Store no backend, database, or AI API secrets.
- Avoid authoritative business calculations that belong in backend services.

## 4. Backend Responsibilities

- Expose versioned application endpoints through FastAPI with Pydantic request and response contracts.
- Authenticate and validate requests when those capabilities are introduced.
- Coordinate repository access, deterministic calculations, ML scores, and optional AI synthesis.
- Enforce human approval before any simulated high-impact operational action.
- Return usable deterministic investigation results when no LLM is configured or available.

## 5. Database Responsibilities

- PostgreSQL is the source of truth for all synthetic operational data and investigation records.
- Store vendor-neutral domain records, relationships, evidence references, ML outputs, recommendations, approvals, and measured outcomes.
- Preserve traceability between investigation conclusions and the synthetic records supporting them.
- Supabase may host PostgreSQL later but must not define core application behavior.

## 6. Domain and Data Access Layer

- Core domain concepts are `WorkOrder`, `Asset`, `Crew`, `Material`, `CostRecord`, `MaintenanceEvent`, `Incident`, and `Location`.
- Domain models and business rules remain independent of database hosts, AI providers, Palantir, and other vendors.
- SQLAlchemy repositories handle persistence; services coordinate use cases and deterministic rules.
- Repository interfaces allow PostgreSQL to be supplemented or replaced later by enterprise-system adapters without changing core business logic.
- V1 should define only the repository and service boundaries required by the initial use case, not a custom connector framework.

## 7. ML Responsibilities

- Use scikit-learn initially to score synthetic work orders for cost-overrun risk.
- Keep risk scoring separate from LLM analysis and expose its inputs, model version, score, and evaluation metadata.
- Treat the model score as decision support, not an authoritative operational decision.
- Allow deterministic rules or manual selection to trigger investigations when an ML model is unavailable.

## 8. AI Responsibilities

- Add the OpenAI Responses API later through an isolated AI provider abstraction.
- Use tool calling and structured outputs to request controlled evidence and return validated results.
- Interpret and synthesize retrieved evidence, identify likely causes, explain uncertainty, and draft recommendations.
- Retrieve only the minimum necessary structured and unstructured context before invoking the LLM.
- Record provider and model metadata, token usage, evidence references, and output validation results.
- Permit provider or model changes without rewriting domain or business logic.

## 9. Separation Between Deterministic Logic and AI

- Calculate authoritative costs, variances, thresholds, dates, and approval state with deterministic backend logic whenever possible.
- Use ML only for cost-overrun risk scoring and use the LLM only for interpretation and synthesis.
- Never rely on the LLM to calculate or persist authoritative business metrics.
- Validate AI structured outputs and ground material claims in retrieved synthetic evidence.
- If AI is disabled or fails, deterministic investigation data and risk evidence remain available.

## 10. Future Integration Boundaries

- An MCP server may later expose approved AtlasOps capabilities without becoming a V1 dependency.
- Palantir Foundry may later be supported only as an optional adapter or provider, never as a core dependency.
- Optional enterprise-system adapters may implement repository boundaries while preserving vendor-neutral services and domain concepts.
- Integrations must not bypass FastAPI authorization, validation, approval, audit, or data-handling rules.
- No integration may introduce real customer or employer/proprietary information into the project.

## 11. Deployment Model

- Deploy the Next.js frontend, FastAPI backend, and PostgreSQL database as a small independent application.
- Host PostgreSQL with Supabase later if useful; retain standard PostgreSQL and SQLAlchemy boundaries.
- Add the scikit-learn model within the backend deployment initially unless scale demonstrates a need to separate it.
- Configure optional AI access only in the backend through environment-held secrets.
- Do not introduce microservices, Kafka, Kubernetes, Redis, or similar infrastructure without demonstrated operational need.

## 12. Key Architecture Principles

- The core application works without an LLM, and AI failure does not remove deterministic investigation capability.
- PostgreSQL remains the source of truth for synthetic operational data.
- FastAPI is the sole application API boundary for the frontend.
- Deterministic code owns authoritative business calculations; AI interprets grounded evidence.
- Retrieve minimal context to control token usage, latency, cost, and data exposure.
- Isolate data sources and AI providers behind narrow interfaces while avoiding speculative frameworks.
- Require human approval before every simulated high-impact operational action.
- Keep V1 simple, vendor-neutral, independently deployable, and low-cost.
- Use only synthetic data; never use employer/proprietary data, schemas, code, screenshots, internal workflows, or business logic.
