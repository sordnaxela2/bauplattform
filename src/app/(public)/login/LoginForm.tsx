"use client";
import { useActionState } from "react";
import { loginAction } from "@/app/actions/auth";
import { Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/forms";

export function LoginForm({ next }: { next?: string }) {
  const [state, action] = useActionState(loginAction, undefined);
  return (
    <form action={action} className="mt-6 space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="E-Mail"><Input name="email" type="email" autoComplete="email" required /></Field>
      <Field label="Passwort"><Input name="password" type="password" autoComplete="current-password" required /></Field>
      {state?.error && <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
      <SubmitButton className="w-full">Anmelden</SubmitButton>
    </form>
  );
}
