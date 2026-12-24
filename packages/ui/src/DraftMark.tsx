/**
 * Says on paper that a revision is not released (`cr-draftmark`): the word Draft in a heavy
 * frame, and one sentence of what that means for the person cutting. When rows are crossed
 * out, the sentence says so first.
 */
export function DraftMark({ children }: { children: string }) {
  return (
    <div className="cr-draftmark" role="note" aria-label="Draft: not released">
      <span className="cr-draftmark-word">Draft</span>
      <span className="cr-draftmark-text">{children}</span>
    </div>
  );
}
