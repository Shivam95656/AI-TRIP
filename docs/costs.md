# Operating cost model

Planning estimate checked against official pages on 26 December 2026. Prices, quotas and tax vary; no purchase has been made. Verify the actual checkout quote before provisioning.

| Component                       | Small staging/launch assumption                                                                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Static frontend                 | $0 compute within a suitable plan's usage allowances; commercial eligibility, bandwidth and build limits vary |
| API                             | From roughly $7/month for Render's entry always-on Node compute                                               |
| Worker                          | Budget another entry compute instance; confirm worker quote separately                                        |
| Supabase                        | Pro starts at $25/month; additional usage/projects/add-ons extra                                              |
| Redis                           | Reserve $10–30/month as an engineering allowance, not a quoted provider price                                 |
| Email, tiles, geocoding/routing | Reserve $10–50/month initially; actual usage and commercial licenses determine cost                           |
| Domain, monitoring, backups     | Add separately; recovery/PITR may materially increase cost                                                    |

This gives an illustrative **$59–119/month before AI, tax, domains, backup add-ons and overages** using two $7 compute allowances. It is not a guarantee that the smallest instances meet performance requirements. [Supabase pricing](https://supabase.com/pricing), [Render Node hosting](https://render.com/hosting/nodejs), [Render static hosting](https://render.com/hosting/static-sites).

## AI arithmetic

The documented standard Gemini 3.5 Flash-Lite rate is $0.30 per million input tokens and $2.50 per million output tokens, including thinking. Confirm the selected model and account at [Google's pricing page](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite).

For 1,000 generated trips at an assumed 8,000 input and 6,000 output tokens each: `8 × $0.30 + 6 × $2.50 = $17.40`. This is an assumed workload, not a measured TripAI benchmark. Assistant tool-selection/final calls, thinking tokens, validation retries, embeddings, additional prompts and provider requests add cost. Count all billable usage using provider invoices; the application's token estimate currently does not include embedding charges or every billable token category.

Set provider spend caps and alerts; use per-user rate limits, generation idempotency and bounded inputs. Do not set displayed cost rates to an old model's price after switching models. Treat free-tier availability and data-use terms as unsuitable assumptions for a production privacy promise until reviewed.
