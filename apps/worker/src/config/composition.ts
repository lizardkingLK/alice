import { Router } from 'express';
import { createRootRouter } from '../routes';
import { createInternalJobsRouter } from '../routes/internal-jobs/internal-jobs.route';

function createRootConfig() {
  const router: Router = Router();
  router.use('/', createRootRouter());
  router.use('/internal/jobs', createInternalJobsRouter());

  return {
    router,
  };
}

export const root = createRootConfig();
