"use client";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { Textarea } from "@/components/ui";
import { askQuestionAction, toggleBookmarkAction } from "@/app/actions/marketplace";

export function BookmarkButton({ tenderId, bookmarked }: { tenderId: string; bookmarked: boolean }) {
  return <ActionButton action={() => toggleBookmarkAction(tenderId)} variant="secondary" size="md">{bookmarked ? "Gemerkt ✓" : "Merken"}</ActionButton>;
}

export function QuestionForm({ tenderId }: { tenderId: string }) {
  return (
    <ActionForm action={(fd) => askQuestionAction(tenderId, fd)} resetOnSuccess successMessage="Rückfrage gesendet.">
      <Textarea name="question" placeholder="Rückfrage zur Ausschreibung stellen …" required />
      <div className="mt-2"><SubmitButton size="sm" variant="secondary">Rückfrage senden</SubmitButton></div>
    </ActionForm>
  );
}
