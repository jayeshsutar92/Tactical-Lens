# PressLens Reusable Agent Skills (`.skills/`)

This directory contains specialized, reusable skills and procedural runbooks that AI agents and developers follow when performing development, maintenance, and verification tasks on the PressLens project.

## Available Skills

| Skill | Path | Description | When to Use |
| :--- | :--- | :--- | :--- |
| **Workspace Navigation & Scope** | [`workspace-navigation/SKILL.md`](file:///d:/Personal%20Project/Tactical-Lens/.skills/workspace-navigation/SKILL.md) | Fast zero-discovery orientation, targeted file inspection, and scope isolation runbook. | On every fresh session or task to eliminate wasteful broad scans. |
| **Code Quality & Linting** | [`code-quality/SKILL.md`](file:///d:/Personal%20Project/Tactical-Lens/.skills/code-quality/SKILL.md) | Enforces zero ESLint errors, strict TypeScript type checking, and Python code quality. | Whenever modifying frontend or backend source files. |
| **Secure Coding & Guardrails** | [`secure-coding/SKILL.md`](file:///d:/Personal%20Project/Tactical-Lens/.skills/secure-coding/SKILL.md) | Procedural security auditing, SQLi prevention, secret protection, input sanitization, and pre-merge verification. | Mandatory during code reviews, security audits, and prior to finalizing API routes or DB queries. |
| **Tactical AI Engineering** | [`tactical-analysis-ai/SKILL.md`](file:///d:/Personal%20Project/Tactical-Lens/.skills/tactical-analysis-ai/SKILL.md) | Standardized workflow for LLM integrations, prompt engineering, structured I/O, and football tactical grounding. | When developing AI-driven tactical analysis features, agents, or tools. |
| **Verification Runner** | [`verification-runner/SKILL.md`](file:///d:/Personal%20Project/Tactical-Lens/.skills/verification-runner/SKILL.md) | Multi-step verification runbook (ESLint, TypeScript, Python syntax/tests) and reporting format. | Mandatory before declaring any coding task complete. |
| **Git Commits & Author Identity** | [`git-commits/SKILL.md`](file:///d:/Personal%20Project/Tactical-Lens/.skills/git-commits/SKILL.md) | Standard procedure for validating git author identity (`Jay <jayeshsutar312@gmail.com>`) and crafting Conventional Commits. | When creating commits, reviewing staged changes, or formatting PRs. |

## Standards Integration

These skills directly execute the principles defined in [`.agents/`](file:///d:/Personal%20Project/Tactical-Lens/.agents):
- [Mandatory Engineering Standards](file:///d:/Personal%20Project/Tactical-Lens/.agents/engineering-standards.md)
- [Workspace Navigation & Scope Guardrails](file:///d:/Personal%20Project/Tactical-Lens/.agents/rules/workspace-scope.md)
- [AI Code Security Rules & Guardrails](file:///d:/Personal%20Project/Tactical-Lens/.agents/rules/security.md)
- [FDE and AI Agent Engineering Standards](file:///d:/Personal%20Project/Tactical-Lens/.agents/ai-agent-standards.md)
- [Git and Commit Conventions](file:///d:/Personal%20Project/Tactical-Lens/.agents/git-conventions.md)
- [Execution and Verification Workflow](file:///d:/Personal%20Project/Tactical-Lens/.agents/execution-workflow.md)

