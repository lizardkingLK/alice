import type { IssueDetailRow, ListIssuesQuery } from '@repo/types';
import { IssueAccessError, IssueNotFoundError } from './issues.errors';
import type {
  IssuesRepository,
  ListIssuesPaginatedResult,
} from './issues.repository';

export class IssuesService {
  constructor(private readonly issuesRepository: IssuesRepository) {}

  async listIssuesPaginated(
    actorId: string,
    query: ListIssuesQuery
  ): Promise<ListIssuesPaginatedResult> {
    const accessibleProjectIds =
      await this.issuesRepository.listAccessibleProjectIds(actorId);

    if (query.projectId && !accessibleProjectIds.includes(query.projectId)) {
      throw new IssueAccessError();
    }

    return this.issuesRepository.listIssuesPaginated(
      accessibleProjectIds,
      query
    );
  }

  async getIssueById(
    actorId: string,
    issueId: string
  ): Promise<IssueDetailRow> {
    const accessibleProjectIds =
      await this.issuesRepository.listAccessibleProjectIds(actorId);
    const issue = await this.issuesRepository.findIssueById(
      issueId,
      accessibleProjectIds
    );

    if (!issue) {
      throw new IssueNotFoundError();
    }

    return issue;
  }
}
