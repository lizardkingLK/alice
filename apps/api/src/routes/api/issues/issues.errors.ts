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

export class IssueGithubNotConfiguredError extends Error {
  constructor(
    message = 'This project has no GitHub App connection or repository bound.'
  ) {
    super(message);
    this.name = 'IssueGithubNotConfiguredError';
  }
}
