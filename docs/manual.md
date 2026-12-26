# Traveller and administrator manual

## Traveller

1. Open Discover to search or filter the catalog, compare up to three destinations, save a destination or inspect its editorial reference details. Costs and seasons are indicative, not live quotes.
2. Choose Plan a trip. Enter origin, destinations, dates and group size, then budget/preferences, interests/accessibility and special instructions. Save a draft to resume later or generate the plan. Demo generation is explicitly labelled; production generation runs in a background worker.
3. In a trip, open Itinerary. Add/edit/delete an activity, drag its handle or use keyboard drag controls, move it to another day and edit notes/times. The save indicator must show saved before leaving. Undo/redo covers the current editor session. Versions restore saved snapshots as a new revision.
4. Resolve overlap/budget warnings deliberately. Location search requires a configured provider; select a result to attach coordinates. The map follows the selected day. Use nearby search or request current location only when desired. Dashed lines are straight-line guides.
5. Optimize a day after all relevant stops have coordinates. Review before/after distance, any optional driving estimate and the proposed order, then confirm. Fixed activities stay in their slots. This is not turn-by-turn navigation.
6. In Budget, add actual expenses using the correct currency, payer and participant names. Attach an uploaded receipt if needed. Inspect categories and suggested settlements. Mixed currencies remain separate; settlement suggestions do not transfer money.
7. In AI companion, ask a trip-specific question or request a change. Review the proposal and confirm explicitly. A stale revision requires refreshing/reviewing the trip; the app never silently overwrites a collaborator's newer work.
8. In Together, an owner creates an invitation bound to an email address. Share the private link (and email is queued when configured). The recipient signs in with that address and accepts within seven days. Editors may change the plan; viewers may read, comment and vote. Presence requires configured Supabase Realtime.
9. In Documents, upload supported tickets/confirmations/receipts, download through authorized access and delete when no longer needed. Never put passport or payment data into assistant prompts.
10. Use exports for itinerary PDF, expense PDF/CSV or calendar ICS, or print. A public link is read-only, expires and can be revoked; private notes, expense details and documents are excluded. Anyone with the link can see public itinerary content.
11. Settings controls profile, image (real services), preferences, notifications and account deletion. Deletion requires the exact `DELETE` confirmation. A production administrator is never granted just by signing up.

The packing checklist currently tracks checked state for the open editor session; persisted completion sync is a remaining enhancement. The installable PWA provides an offline notice, not offline access to sensitive trips.

## Administrator

The operator must assign the first administrator using trusted SQL after that person's verified signup; see the database guide. Demo sessions cannot enter administration.

Overview shows real row counts and recent recorded model usage. Costs are labelled unavailable until rates are configured. Provider health reflects only requests observed by the current API process. The resource views are paginated.

- Profiles: review a person, suspend/restore sign-in or grant/remove administrator status. You cannot change your own privileges through this screen. Role operations use trusted server Auth APIs and are audited.
- Destinations: edit the name/description and publication flag. Rich catalog creation and attraction authoring currently use reviewed SQL/seed content; the UI is not a full CMS.
- Knowledge: paste text you own or are licensed to use, with source URL, destination and license. Ingestion chunks, embeds and commits transactionally. Delete obsolete documents; reindex when changing embedding models.
- Reports: review reported content and resolve it. A resolved flag is a moderation record, not automatic removal of all underlying content.
- Jobs: inspect failed/queued generation records. Diagnose configuration/queue/provider failures before asking a user to retry. Never edit a saved itinerary merely to hide a job failure.
- Audit: inspect administrative and trip actions. Limit staff access to necessary roles.
- Feature flags: temporarily disable AI generation, assistant or public sharing during an incident. Turning off creation does not retroactively remove downloaded exports.

## Troubleshooting

“API unavailable”: start both web and API, check `/api/v1/health`, ports and CORS. “AI not configured”: preserve the draft, configure server/worker keys and Redis, then retry. “Conflict”: reload and review the newer version. “Coordinates required”: select verified locations first. “Forecast unavailable”: the trip may be beyond the provider horizon. “Invitation rejected”: check signed-in email, expiration and prior acceptance. Do not solve permission errors by disabling RLS.
