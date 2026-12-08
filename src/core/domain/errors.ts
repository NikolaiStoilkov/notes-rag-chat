export abstract class DomainError extends Error {
  abstract readonly code: string;
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class InvalidInputError extends DomainError {
  readonly code = "INVALID_INPUT";
}

export class UnsupportedDocumentError extends DomainError {
  readonly code = "UNSUPPORTED_DOCUMENT";
}

export class DocumentNotFoundError extends DomainError {
  readonly code = "NOT_FOUND";
}

/** The LLM provider failed, refused or returned something unusable. */
export class AnswerGenerationError extends DomainError {
  readonly code = "GENERATION_FAILED";
  constructor(
    message: string,
    readonly retryable = true,
  ) {
    super(message);
  }
}
