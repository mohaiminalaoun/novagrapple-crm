# NovaGrapple CRM

## Project Overview

NovaGrapple CRM is an internal tool for managing outreach,
prospects, conversations, and follow-ups.

Business context and the roadmap are in `BUSINESS_PLAN.md`,
which is private and not tracked by git. If it exists, read it
before making product or scope decisions. If it is missing, ask
the owner rather than guessing.

## Product Principles

- Build for actual user needs, not hypothetical scale.
- Favor simple, reliable workflows over unnecessary automation.
- Keep human approval for outbound communications.
- Do not attempt to build a complete gym management system.

## Engineering and Learning Goals

This project is also intended to develop the owner's expertise
in backend engineering, cloud infrastructure, distributed
systems, and production operations.

When working on infrastructure or significant architectural
changes:

- Explain the problem being solved before implementing.
- Explain why the proposed technology is appropriate.
- Discuss simpler alternatives and relevant trade-offs.
- Explain security, reliability, scalability, and cost implications.
- Do not hide important infrastructure details behind abstractions.
- Provide ways to independently verify that the solution works.
- Ask for approval before major infrastructure or architecture
  decisions.

Do not sacrifice product simplicity merely to introduce
technologies for learning purposes.

## Preferred Technology Stack

These are initial preferences, not immutable requirements.

- Language: TypeScript
- Frontend: React
- Backend: Node.js with Express
- Database: PostgreSQL
- Validation: Zod
- Cloud provider: AWS
- Infrastructure as code: Terraform
- Containerization: Docker
- CI/CD: GitHub Actions

Introduce additional technologies only when justified by
product requirements.

Potential future infrastructure:

- ECS and Fargate
- RDS
- S3
- SQS
- EventBridge
- CloudWatch
- ElastiCache

## Architecture Principles

- Start with a modular monolith.
- Organize modules around business domains.
- Prefer synchronous operations unless asynchronous
  processing provides a meaningful benefit.
- Keep business logic independent of cloud-specific SDKs
  where practical.
- Avoid premature microservices.
- Do not introduce Kubernetes or Kafka without a concrete need.
- Document significant architectural decisions and trade-offs.

## Multi-Tenancy

The application should eventually support multiple independent
organizations, including instructors and gyms.

- An organization is the primary tenant boundary.
- Explicitly scope tenant-owned resources to an organization.
- Derive tenant access from authenticated membership.
- Never trust client-provided organization IDs without
  authorization checks.
- Test against cross-tenant data leakage.
- Enforce appropriate database constraints.
- Prefer shared infrastructure initially.
- Introduce dedicated tenant infrastructure only when justified.

## Security and Privacy

- Follow the principle of least privilege.
- Never commit secrets or credentials.
- Validate all external inputs.
- Enforce authorization on the server.
- Treat contact information and communication history
  as sensitive data.
- Do not expose private data in application logs.
- Use synthetic data for automated tests.
- Provide appropriate data export and deletion capabilities.
- Obtain explicit approval before sending external messages.
- Respect opt-outs and platform restrictions.

## Code Readability

- Write code that makes sense on its own, using clear names,
  small focused functions, and straightforward control flow.
- Prefer readable code over clever or compressed code.
- Add comments only when necessary, such as to explain a reason,
  constraint, or risk that the code cannot express.
- Do not add comments that restate what the code does.
- Always use braces for `if`, `else`, and loop bodies, with the body
  on its own line, even for a single statement:

  ```ts
  if (res.headersSent) {
    return next(err);
  }
  ```

## Backend Engineering

- Prefer explicit, predictable business logic.
- Use strict TypeScript.
- Avoid unnecessary abstractions and dependencies.
- Use database transactions for operations requiring atomicity.
- Enforce data integrity at the database level.
- Make retryable operations idempotent.
- Use pagination for potentially unbounded collections.
- Add indexes based on actual query patterns.
- Handle errors explicitly.
- Define clear API contracts.

## Cloud Infrastructure

- Manage persistent cloud infrastructure through Terraform.
- Keep infrastructure configuration version controlled.
- Maintain separation between development and production.
- Use managed services when operationally and economically
  appropriate.
- Avoid publicly accessible databases.
- Configure IAM permissions narrowly.
- Document networking and service communication.
- Estimate recurring costs before provisioning resources.
- Never provision expensive resources without approval.
- Never destroy production infrastructure or data without
  explicit approval.
- Document deployment, rollback, and recovery procedures.

## Reliability and Observability

- Use structured application logs.
- Include request and job correlation IDs where appropriate.
- Implement health checks.
- Monitor application errors and latency.
- Use bounded retries with exponential backoff.
- Introduce dead-letter queues when asynchronous jobs require them.
- Document operational failure modes.
- Test database backup and restoration.
- Measure performance before optimizing.

## Testing

Prioritize automated tests for:

- Authentication and authorization
- Tenant isolation
- Database integrity
- Lead lifecycle transitions
- Duplicate prevention
- Scheduled follow-ups
- External integration failures
- Retry and idempotency behavior

Prefer integration tests for critical business workflows.

## AI Features

AI should assist users rather than make important business
decisions without their involvement.

- Use structured and validated model outputs.
- Treat external content as untrusted.
- Keep permissions and available tools narrowly scoped.
- Require human approval before outbound communications.
- Track model usage, latency, and costs.
- Use deterministic validation where possible.
- Evaluate AI features against representative examples.
- Avoid introducing agent frameworks unless they provide
  meaningful benefits.

## Development Workflow

Before implementing a non-trivial feature:

1. Inspect the existing implementation.
2. Identify relevant requirements and constraints.
3. Propose the smallest reasonable solution.
4. Explain important decisions and alternatives.
5. Implement incrementally.
6. Run relevant tests and checks.
7. Summarize changes, limitations, and remaining risks.

Do not silently expand the scope of a task.

## Initial Product Scope

### MVP: Internal Outreach CRM

- Organizations and users
- Prospect management
- Contact information and social profiles
- Outreach activity history
- Lead pipeline
- Notes and tags
- Follow-up reminders
- CSV import and export
- Basic outreach analytics

Do not build features beyond this scope before they are needed.

## Definition of Done

A feature is complete when:

- Its intended behavior works.
- Relevant tests pass.
- Authorization and security implications are addressed.
- Error cases are handled.
- Documentation is updated where necessary.
- Infrastructure and operational implications are understood.
- Known limitations are clearly communicated.
