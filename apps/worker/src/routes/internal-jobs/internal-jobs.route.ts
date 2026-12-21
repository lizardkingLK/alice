import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { enqueueGithubWebhookFromApi } from './internal-jobs.service';

function readAuthorization(req: Request): string | undefined {
  return typeof req.headers.authorization === 'string'
    ? req.headers.authorization
    : undefined;
}

export function createInternalJobsRouter(): Router {
  const router: Router = Router();

  router.post(
    '/github-webhook',
    (req: Request, res: Response, next: NextFunction) => {
      enqueueGithubWebhookFromApi({
        authorizationHeader: readAuthorization(req),
        body: req.body,
      })
        .then((outcome) => {
          res.status(outcome.status).json(outcome.body);
        })
        .catch(next);
    }
  );

  return router;
}
