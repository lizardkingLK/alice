# Users feature documentation

| Document                                                 | Description                                                                     | Status       |
| -------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------ |
| [USER_MANAGEMENT.md](./USER_MANAGEMENT.md)               | Registry UI, invitation emails, activate/deactivate, RBAC status                | Living       |
| [ACCOUNT_DEACTIVATION.md](./ACCOUNT_DEACTIVATION.md)     | Offboarding: admin + self-deactivate + webhook → shared `deactivateUser` helper | Phase 1 done |
| [USER_MEMBERSHIP_STATUS.md](./USER_MEMBERSHIP_STATUS.md) | Pending → active membership (invite onboarding) vs kill switch — orthogonal     | **Living**   |
| [USER_LIMIT.md](./USER_LIMIT.md)                         | Workspace seat cap via `USER_LIMIT_ENABLED` / `USER_LIMIT`                      | **Living**   |

Quick links:

- Implementation: `apps/web/app/users/`
- Schema: `public.users` in `packages/db/prisma/schema.prisma`
- Auth flows (invite + reset diagrams): `docs/auth/AUTHENTICATION.md`
- Authorization plan: `docs/auth/RBAC_AUTHORIZATION_SKELETON.md`
- Access allowlist (admission + `/users?tab=allowlist` admin UI): [../access/](../access/) (**Living**)
