"use client";
import { useActionState } from "react";
import { registerAction } from "@/app/actions/auth";
import { Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/forms";

export function RegisterForm({ next, defaultKind }: { next?: string; defaultKind: "client" | "contractor" }) {
  const [state, action] = useActionState(registerAction, undefined);
  const fe = state?.fieldErrors ?? {};
  return (
    <form action={action} className="mt-6 space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <fieldset>
        <legend className="mb-2 text-[13px] font-medium">Ich möchte …</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {[["client", "Bauaufträge vergeben", "Bauträger, Bestandshalter, Architekt, Bauherr"], ["contractor", "Aufträge ausführen", "Handwerks- und Bauunternehmen"], ["both", "Beides", "z. B. Generalunternehmer"]].map(([v, l, d]) => (
            <label key={v} className="cursor-pointer rounded-md border border-border-strong bg-surface p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
              <input type="radio" name="kind" value={v} defaultChecked={v === defaultKind} className="sr-only" />
              <span className="block font-medium">{l}</span><span className="block text-xs text-ink-3">{d}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Ihr Name" error={fe.name} required><Input name="name" autoComplete="name" /></Field>
        <Field label="Firma" error={fe.company} required><Input name="company" autoComplete="organization" /></Field>
        <Field label="E-Mail" error={fe.email} required><Input name="email" type="email" autoComplete="email" /></Field>
        <Field label="Passwort" error={fe.password} hint="Mindestens 10 Zeichen" required><Input name="password" type="password" autoComplete="new-password" /></Field>
        <Field label="PLZ" error={fe.postalCode} required><Input name="postalCode" inputMode="numeric" maxLength={5} /></Field>
        <Field label="Ort" error={fe.city} required><Input name="city" /></Field>
      </div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="privacy" className="mt-1" /><span>Ich habe die Datenschutzhinweise gelesen und stimme der Verarbeitung meiner Daten zur Nutzung der Plattform zu.</span></label>
      {fe.privacy && <p className="text-xs text-bad">{fe.privacy}</p>}
      {state?.error && <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
      <SubmitButton className="w-full">Zugang anlegen</SubmitButton>
    </form>
  );
}
