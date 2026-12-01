# LivePulse – Real-Time Audience Engagement & Polling

React + TypeScript + Vite + Tailwind front end, hosted on **GitHub Pages**; **Supabase** (Postgres, Auth, Realtime, RLS) as the backend; **GitHub Actions** for deployment. No Vercel, Firebase or paid infrastructure.

## Three experiences

| Module | Route | Who |
|---|---|---|
| Admin portal | `#/admin` | Signed-in administrators: events, questions, QR code, open/close voting, results visibility, reset/archive, CSV export, history |
| Audience voting | `#/e/<event-id>` (the QR code target) | Anonymous attendees on phones |
| Live presentation dashboard | `#/present/<event-id>` | Organizers on LED/projector (admin sign-in required) |

Hash routing (`#/…`) is used so deep links work on GitHub Pages without server rewrites.

## Setup

### 1. Supabase
1. Create a free project at supabase.com.
2. **SQL Editor** → run, in order: [`20260101000000_livepulse_init.sql`](supabase/migrations/20260101000000_livepulse_init.sql), [`20260102000000_run_flow.sql`](supabase/migrations/20260102000000_run_flow.sql) (guided timer/results flow), [`20260103000000_attendees_and_limits.sql`](supabase/migrations/20260103000000_attendees_and_limits.sql) (attendee name/email/phone and the 10-question limit) , [`20260104000000_completion_state.sql`](supabase/migrations/20260104000000_completion_state.sql) (powers the "you have completed all questions" screen) and [`20260105000000_question_order.sql`](supabase/migrations/20260105000000_question_order.sql) (new questions always append in order, even when several are saved at once).
3. **Authentication → Providers**: keep Email enabled; turn **off** "Allow new users to sign up" (admins are invited by you).
4. **Authentication → Users → Add user** to create your admin account.
5. Promote it to admin (SQL Editor):
   ```sql
   update public.profiles set role = 'admin'
   where user_id = (select id from auth.users where email = 'you@example.com');
   ```
6. **Authentication → URL configuration**: set Site URL to your GitHub Pages URL.
7. Copy **Project URL** and **anon public key** from *Project Settings → API*.

### 2. Run locally
```powershell
copy .env.example .env      # fill in the two values
npm install
npm run dev
```

### 3. Deploy to GitHub Pages
1. Push this repo to GitHub (branch `main`).
2. **Settings → Pages → Source: GitHub Actions**.
3. **Settings → Secrets and variables → Actions → Variables**: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Push to `main` (or run the workflow manually). The site publishes at `https://<user>.github.io/<repo>/`.

## Running an event
1. **New event** → set status **Live** (add an optional access code; it's stored hashed, so note it down).
2. Add questions (single or multiple choice), **up to 10 per event**. Each question has a voting timer — **30 seconds by default**, editable per question.
   - By default attendees must give their **name and email** (phone is optional) before they can vote. Untick *Ask attendees for their details* in the event form for fully anonymous voting. An email can join an event only once; joining again with the same email on another phone re-attaches to the same person, so they cannot vote twice.
   - The Excel export can add a **Submissions** sheet (one row per person per question: name, email, phone, question, answer, submitted at) and an **Attendees** sheet (one row per person).
   - The admin **Questions** tab starts with a *Default attendee details* block (1 Name, 2 Email address, 3 Phone number — optional) with an on/off switch.
   - After an attendee submits the **last** question their phone shows a celebration screen: "You're all done, <first name>!", a thank-you note and a recap of their own answers.
3. **QR & share** tab → show/download the QR code.
4. Open **Presentation** on the big screen and press the full-screen button. It is a guided flow driven by one button (or **Space / →**):
   - **Start question N** → a simple screen: the question, its options, a 30-second countdown ring and a live "votes in" count. No percentages yet. Voting closes automatically at 0.
   - **Show results** (can be pressed early) → percentages, animated bars, a donut chart, winner, turnout. The audience phones show the same results.
   - **Next question** → starts the next question's timer. After the last one the button reads **Finish poll**.
5. **Results** tab → per-question results, **CSV**, and **Export to Excel**: pick which questions (rows) and columns to include, and a layout (one row per answer option, or one row per question). Ended events live under **History**.
6. The admin **Live control** tab runs the same flow without the big screen: one click on **Start question** opens voting and starts the timer, **Show results** closes voting, **Next question** moves on. The question cards also keep manual **Open voting / Close voting / Show results** controls.
7. Every answer option has its own colour (A blue, B gold, C teal, …), the same in bars, donut, summary and phone screens.

## How votes are secured
- The browser only has the public anon key; every table is closed to `anon` by RLS. Admin access requires `profiles.role = 'admin'`.
- Audience actions go through `SECURITY DEFINER` functions (`join_event`, `get_audience_state`, `submit_vote`, `get_question_results`) that validate event status, access code (bcrypt), question state, voting window and selection count in one transaction.
- Each browser generates a random 256-bit participant token; only its SHA-256 hash is stored in `participants`.
- Database guarantees: unique `(participant, question)` partial index for single-choice; unique `(participant, question, option)` for multiple-choice; composite foreign keys ensure options/participants belong to the right question/event; a `BEFORE INSERT` trigger enforces `max_selections` under an advisory lock; one active question per event.
- Results are hidden from the audience until `results_visible` is enabled; the RPC refuses otherwise.
- Percentages are computed in SQL from real vote rows: *votes for option ÷ distinct voters on that question* (for multiple choice they can sum to more than 100%).

> **Honest limitation:** anonymous voting cannot stop a determined person from clearing browser storage to get a fresh token. The access code, short voting windows and an event-only link limit abuse; for stronger guarantees add per-attendee codes or CAPTCHA via an Edge Function.

## Realtime
The admin dashboards and presentation screen subscribe to Supabase Realtime (`votes`, `questions`) with polling fallbacks. The audience page polls every 3 s (Realtime on the anonymous role would require exposing tables).

## Project layout
```
src/lib        supabase client, auth, hooks, csv, participant token
src/components forms, result bars, shared UI
src/pages      admin/*, VotePage, PresentationPage
supabase/migrations   schema, RLS, RPC functions
.github/workflows     GitHub Pages deployment
```
