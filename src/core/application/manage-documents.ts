import type { SourceDocument } from "../domain/document.js";
import { DocumentNotFoundError } from "../domain/errors.js";
import type { ManageDocuments } from "../ports/inbound.js";
import type { KnowledgeStore } from "../ports/outbound.js";

export class ManageDocumentsUseCase implements ManageDocuments {
  constructor(private readonly store: KnowledgeStore) {}

  list(): Promise<SourceDocument[]> {
    return this.store.listDocuments();
  }

  async delete(id: string): Promise<void> {
    if (!(await this.store.deleteDocument(id))) throw new DocumentNotFoundError(`Document ${id} not found.`);
  }
}
