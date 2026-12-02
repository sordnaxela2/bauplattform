# Datenbankschema

PostgreSQL 16, definiert in `src/db/schema.ts` (Drizzle ORM), angelegt mit `npm run db:push`. 58 Tabellen.

## Konventionen
- Primärschlüssel `uuid` (`gen_random_uuid()`), Zeitstempel `timestamptz`.
- **Geld**: `bigint` in Cent (Spaltenname endet auf `Cents`). **Mengen**: `numeric(16,3)`. **Prozente**: Basispunkte (`Bp`).
- Mandantenbezug über `organization_id` an jeder fachlichen Tabelle; Prüfung in der Service-Schicht.
- Herkunft von Werten über Enum `value_source` (`confirmed`, `estimated`, `extracted`, `ai_suggested`, `unknown`).
- Unveränderliche Snapshots (`*_versions`) speichern JSON plus `sha256`.

## Tabellen nach Bereich
| Bereich | Tabellen |
|---|---|
| Identität und Organisation | `users`, `organizations`, `organization_members`, `permissions`, `certifications`, `reference_projects`, `organization_trades`, `subscriptions` |
| Katalog | `trade_categories`, `trades`, `question_templates`, `question_options`, `conditional_rules`, `boq_generation_rules` |
| Projekte und Budget | `properties`, `projects`, `project_members`, `cost_groups` (DIN 276), `project_budgets` |
| Auftragserstellung | `tender_drafts`, `tender_responses` |
| Ausschreibung | `tenders`, `tender_packages`, `tender_package_items`, `tender_invitations`, `tender_bookmarks`, `tender_questions` |
| Leistungsverzeichnis | `bill_of_quantities`, `boq_sections`, `boq_items`, `boq_versions` |
| Dokumente | `documents`, `document_versions` |
| Angebote | `bids`, `bid_items`, `bid_versions` |
| Verträge | `contracts`, `contract_items`, `contract_versions`, `change_orders`, `measurements`, `progress_reports` |
| Rechnungen und Zahlungen | `invoices`, `invoice_items`, `invoice_approvals`, `payments`, `payment_requests` |
| Finanzierung | `financing_facilities`, `drawdown_requests`, `drawdown_items` |
| Buchhaltung und Steuern | `accounting_settings` (DATEV, Rechnungskontakt, Kostenstellen), `partner_accounts` (Kreditoren/Debitoren), `export_runs` (Exportprotokoll mit SHA-256), `tax_exemption_certificates` (§ 48b EStG) |
| Öffentliche API | `api_keys` (Schlüssel je Organisation, nur SHA-256-Hash, Scopes, Ablauf, Widerruf) |
| Kommunikation | `conversations`, `messages`, `notifications`, `email_outbox`, `reviews` |
| Betrieb | `audit_logs`, `ai_requests`, `number_sequences` |

## Wichtige Enums
- `org_kind`: client, contractor, both, bank, platform
- `member_role`: owner, admin, project_manager, site_manager, architect, commercial, accountant, member, viewer
- `bid_status`: draft, submitted, withdrawn, awarded, rejected
- `change_order_status`: draft, submitted, approved, rejected, withdrawn
- Rechnungsstatus: draft → submitted → technically_approved → commercially_approved → payment_released → partially_paid / paid
  (außerdem rejected, cancelled; „Zurückgeben“ setzt auf submitted zurück, die Prüfung beginnt erneut)
- `approval_stage`: technical, commercial, payment_release; `approval_decision`: approved, rejected, returned

## Kernbeziehungen
```
organizations 1─n projects 1─n project_budgets (je Kostengruppe)
projects 1─n tenders 1─1 bill_of_quantities 1─n boq_sections 1─n boq_items
tenders 1─n bids 1─n bid_items (→ boq_items)
bids (awarded) 1─1 contracts 1─n contract_items, contract_versions, change_orders
contracts 1─n invoices 1─n invoice_items, invoice_approvals, payments
projects 1─n financing_facilities 1─n drawdown_requests
```

## Rechenregeln, die das Schema abbildet
- **Auftragssumme** `contracts.currentNetCents` = Ursprungssumme + genehmigte Nachträge.
- **Kumulative Rechnung**: Positionen kumuliert → minus Nachlass → minus Sicherheitseinbehalt → minus Vorrechnungen
  (netto) → USt (0 bei §13b). Freigegebene Rechnungen werden als Snapshot mit sha256 festgeschrieben.
- **Prognose je Kostengruppe** ohne Doppelzählung: vergeben = max(Auftrag + offene + erwartete Nachträge, genehmigt);
  nicht vergeben = max(Budget, Schätzung der Ausschreibung) + erwartete Nachträge.
- **Nummernkreise** pro Organisation in `number_sequences` (Ausschreibung, Vertrag, Rechnung), vergeben per `UPDATE … RETURNING`.
