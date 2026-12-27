# duckboard

Task boards for the AI Tech Team and QuackHacks.

## How it works

1. One login covers both clubs. Each person is a member or an exec in one club or both, and the switcher at the top of the sidebar picks which one you're looking at.
2. Execs add people by email on Invite people, with a role in each club. Those people sign in to the site with that email and enter their name. There are no links to send.
3. An exec starts a project for a term (Fall, Winter or Spring), with a scope of work and first deliverables. Each deliverable becomes a card. A published project goes to a lead right away, and the exec picks the team. The scope of work may be under NDA, so only the exec who uploaded it and the lead can open it. Anyone else asks, and the uploader, the lead and the President must all approve. Every open is logged. The file is encrypted in the browser with a password before upload, so the server only stores scrambled data. The uploader shares the password with the people who are approved.
4. A project can start as a draft instead, for scoping before a client signs or for a later term. A draft needs no lead, and only execs and the people invited to it can see it. Once it has a lead, it's published to the team.
5. Once a board is published, moving a due date needs a written reason. Cards count as on time against their first due date. Every card keeps its comments and a history of changes. Assignments, comments and new boards notify the people involved in the app and by email, and anyone can turn the emails off.
6. At the end of the term an exec closes the project, which makes the board read-only.
7. On the Tech Team, closing a project opens reviews: each member rates their teammates and their lead.
8. Everyone keeps a weekly log, as done or to-do. Type a list, or type, dictate, record or photograph your notes and the app splits them into items to check before they're added. Pull requests you merged that week are suggested as done items, and you can also email your week in from your duckboard address. Execs can read anyone's week. Each exec holds a seat (President, Vice President, or Director of Projects, Education or Media) that comes with starter KPIs. A KPI has a target for the term and is either a count or dollars that add up week by week, so a light week can be made up later, or a number or percent that's updated when it changes. When an exec logs a done item, the app suggests which of their KPIs it counts toward and by how much, for example "Secured $500 from Acme" adds $500 to Funding secured. The exec confirms the suggestion before it saves. Profiles show each person's weekly log and KPIs to themselves and to execs. The exec overview shows everyone's week and seat side by side.
9. Leads link the project's GitHub repos. A pull request that names a card in its title or branch, like `DB-12`, shows up on that card. For repos the app can't see, paste the pull request link on the card.

## Who can do what

| | Member | Lead | Exec |
|---|---|---|---|
| Boards | Their team's published boards | Their projects, drafts too | Every board in the club |
| Cards | Add, move, comment | Also delete, set due dates, plan sprints | Same as lead |
| Projects | | | Assign leads and teams, close projects |
| Stats | Their own | Theirs and their team's | Everyone in the club |
| Reviews | Write them | Read their team's, never their own | Read all |
| Weekly log | Their own | Their own | Their own; read everyone's |
| KPIs | | | Their own; read other execs' |

Built with Next.js on Cloudflare Workers, D1 and Cloudflare Access. Setup is in [docs/deploy.md](docs/deploy.md).
