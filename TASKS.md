# RS Cleaning Collective — 2.0 Task List

Sorted from simplest to biggest. We'll tick items off as we complete them.

## Phase 1: Simple & Quick Wins
- [x] **1. Update phone number** — Change phone number everywhere on the site (and Sanity Site Settings) to `202-262-6379`.
- [x] **2. Fix About page** — Remove the diamond/hexagon photo with Ryann's face (both the shape and the photo) and clean up the duplicated closing line.
- [x] **3. Add Service Areas** — Add **Anne Arundel County** and **Washington, DC**.
- [ ] **4. Lower quote pricing** — Adjust auto-quote per-sq-ft rates so estimates come out lower. *(Pending: Ibukun to get final approved rates from Joshua; currently `$0.17/sq ft` Standard, `$0.28/sq ft` Deep.)*
- [ ] **5. Standard Clean booking rule** *(PAUSED — Joshua said "pause on this" on 14 Dec; confirm before building)* — Prevent new clients from blindly booking a Standard Clean unless they've already had a Deep Clean or a property walkthrough first.

## Phase 2: Medium Features
- [x] **6. Tips on invoices** — Add **15%**, **20%**, and **Custom amount** tip options on each invoice, auto-calculated as a percentage of the amount owed and added to the total. *(Built on `revamp/v2-design` — ready to deploy migration + Edge Functions when going live)*
- [x] **7. Appointment reminders** — Automated **SMS and Email** reminders sent to clients before upcoming cleanings (SMS scoped for ~50 clients/month). *(Email Edge Function `appointment-reminders` built on `revamp/v2-design`; SMS can be added once Twilio is set up)*
- [ ] **8. Google Reviews sync & post-clean requests** — Automatically send a review request (email/SMS) after each completed clean using Ryann's Google review link *(Ibukun to provide link)*, and auto-pull/display Google reviews on the website.
- [ ] **9. AI support chatbot** — Customer support AI bot on the website for common questions, support, and offers. *(Pending: confirm exact Q&A/support scope Ryann wants the bot to handle.)*
- [ ] **10. Waitlist** — Simple waitlist signup when recurring slots are full, notifying clients when an open spot becomes available.

## Phase 3: Bigger 2.0 Features & Website Revamp
- [ ] **11. Website Revamp** *(Verify scope — not explicitly requested in the Dec 13–17 chat; confirm whether a full visual redesign is still desired or only the targeted 2.0 updates)* — Redesign/refresh the visual look, layout, and UX of the public website.
- [x] **12. Client Account Portal** — Client login to book/reschedule, view past/upcoming bookings, download prior invoices for taxes, view points/credits, and message the team. *(Built on `revamp/v2-design`: `client-login.html`, `client-portal.html`, `assets/js/client-portal.js`, and `20270101_client_portal_and_referrals.sql`)*
- [ ] **13. Saved cards & auto-billing** — Store client cards on file (Square) for automatic recurring and commercial billing so clients don't have to re-enter card info each time.
- [x] **14. Referral & points program** — Award bonus points/credits to both the referrer and the new client (referral chain), redeemable for discounts on future cleans. *(Built on `revamp/v2-design`: unique `RS-XXXXXX` referral links, `?ref=` attribution on quotes & bookings, `points_ledger` history, and Client Portal rewards view)*
- [x] **15. Team calendar & job assignment** — Assign booked jobs and time slots to specific cleaners (e.g., Nikki's recurring schedule), **automatically email job details to the assigned cleaner**, and optionally support auto-assignment. *(Built on `revamp/v2-design`: `team_members` + `bookings.assigned_cleaner` migration, `assign-booking-cleaner` Edge Function, and Admin Dashboard assignment UI + filter)*
- [ ] **16. Expense, accounting & mileage tracker (Plaid — Full FreshBooks Replacement)** — Replace FreshBooks completely (not syncing from FreshBooks): auto-track expenses directly from Ryann's business bank/card accounts via Plaid, basic accounting, plus manual mileage logging (requires Ryann's permanent business address and capturing customer address on every booking if distance estimation is added).

---

## Gaps & Open Confirmations (from Chat Review)
- **#4 Quote pricing:** Waiting on final approved lower per-sq-ft rates from Joshua.
- **#5 Standard Clean rule:** Paused by Joshua on 14 Dec — do not build until confirmed.
- **#8 Google Reviews:** Waiting on Ryann's Google review link.
- **#9 AI Chatbot:** Confirm exact topics/support flows Ryann expects it to answer.
- **#11 Website Revamp:** Not mentioned in the chat; confirm if this stays in scope.
- **#15 Job assignment:** Confirm manual assignment vs. automatic assignment (cleaner email notifications included).
- **#16 Expense/mileage:** Collect Ryann's permanent business address if distance-based mileage estimation is wanted alongside manual logging.

## Notes & Limitations
- **Reviews (Website + Google):** Google does not allow third-party websites to submit reviews directly to Google. We will send clients to Google to review after each clean and sync those reviews back onto the website.
- **Mileage tracking:** Automatic background GPS tracking isn't possible on a web app; mileage will be logged manually (or estimated by address distance using Ryann's permanent address + booking address).
- **Plaid:** Free on the Trial plan (up to 10 bank connections) or ~\$0.25–\$0.30/month per bank login on Pay-as-you-go; requires Plaid Production approval.
- **Client handoff & ownership:** Transfer/keep code on **Ryann's own GitHub account** (where she can add future developers as team members) and share full credentials/access to all accounts so she has independent ownership. Note that this custom-built site cannot be migrated to Wix or WordPress without rebuilding.
