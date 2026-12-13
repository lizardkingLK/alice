export class IssueAccessError extends Error {
  constructor(message = "You're not a member of this project.") {
    super(message);
    this.name = 'IssueAccessError';
  }
}

export class IssueNotFoundError extends Error {
  constructor(message = 'Issue not found') {
    super(message);
    this.name = 'IssueNotFoundError';
  }
}
