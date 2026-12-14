# duckboard

Task boards for the AI Tech Team and QuackHacks. Not live yet.

## How it works

1. One login covers both clubs. Each person is a member or an exec in one club or both, and the switcher at the top of the sidebar picks which one you're looking at.
2. Execs invite people with a link that already has the club and role set. New people sign in and enter their name.
3. An exec gives a project to a lead for a term (Fall, Winter or Spring), with a scope of work and first deliverables. Each deliverable becomes a card. The exec picks the team.
4. The lead sets up sprints, cards and due dates as a draft, then publishes the board to the team.
5. Once a board is published, moving a due date needs a written reason. Cards count as on time against their first due date. Every card keeps its comments and a history of changes.
6. At the end of the term an exec closes the project, which makes the board read-only. Start next term copies it into a new project linked to the old one.
7. On the Tech Team, closing a project opens reviews: each member rates their teammates and their lead.
8. Leads link the project's GitHub repos. A pull request that names a card in its title or branch, like `DB-12`, shows up on that card. For repos the app can't see, paste the pull request link on the card.

## Who can do what

| | Member | Lead | Exec |
|---|---|---|---|
| Boards | Their team's published boards | Their projects, drafts too | Every board in the club |
| Cards | Add, move, comment | Also delete, set due dates, plan sprints | Same as lead |
| Projects | | | Assign leads and teams, close projects |
| Stats | Their own | Theirs and their team's | Everyone in the club |
| Reviews | Write them | Read their team's, never their own | Read all |

An exec in one club only sees that club's part of someone's stats.

## Running it locally

```sh
npm install
cp .dev.vars.example .dev.vars   # set DEV_USER_EMAIL to your email
npx wrangler d1 migrations apply duckboard --local
npx wrangler d1 execute duckboard --local --command "INSERT INTO users (email) VALUES ('you@example.com'); INSERT INTO space_members (space_id, user_id, role) SELECT s.id, u.id, 'exec' FROM users u, spaces s WHERE u.email = 'you@example.com'"
npm run dev                      # open localhost:3000 and enter your name
```

To see the app as someone else, set a `dev_as` cookie on localhost to their email. It only works in development.

Built with Next.js on Cloudflare Workers ([OpenNext](https://opennext.js.org/cloudflare)), D1 and Cloudflare Access, all on the free tier. Deploying and the GitHub App setup are in [docs/deploy.md](docs/deploy.md).
