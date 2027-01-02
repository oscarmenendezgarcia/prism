# Security

## Supported versions

| Version | Supported |
|---------|-----------|
| 2.0 (beta) | Yes |
| 1.x and older | No |

## Reporting a vulnerability

Report it privately through GitHub: on
[the repository](https://github.com/oscarmenendezgarcia/prism), *Security → Report a
vulnerability*. If you cannot use GitHub, write to
[prismkanban@proton.me](mailto:prismkanban@proton.me). Please do not open a public issue.

Say what is affected, how to reproduce it, and the version. You will get an answer where you wrote.

## Security model

**Where it listens.** Prism listens on `127.0.0.1` by default. There it refuses requests whose
`Host` header does not name this machine or a name in `ALLOWED_HOSTS` (against DNS rebinding).
On any address, it refuses browser requests whose `Origin` is neither same-origin nor in
`ALLOWED_ORIGINS`. Listening anywhere else (`PRISM_HOST`, `--host`, or a Docker port published
without `127.0.0.1:`) exposes the sign-in page to whoever can reach it; put it behind HTTPS.

**Accounts.** Apart from signing in, making the first account, and opening an invitation, a
reset link or one that connects an agent, every request to the API needs an account. The first account, the admin, is made
with a setup code the server prints on its first run and keeps in `<dataDir>/setup-code`, so
whoever arrives first cannot take it. Roles — viewer, member, admin — are checked on every route
(`src/utils/permissions.js`); a route that is not listed may be read by anyone signed in and
changed only by an admin. Failed sign-ins are limited per client and per email.

**Sessions.** An `HttpOnly`, `SameSite=Lax` cookie, `Secure` over HTTPS, valid for 30 days and
renewed with use. Turning an account off ends its sessions.

**Secrets at rest.** Passwords are scrypt hashes. Sessions, API tokens, and the links
of invitations, resets and agents are stored only as SHA-256 hashes: a copy of the database gives no way in
(`src/services/accounts.js`).

**Who signs a change** comes from the session or the token, never from the request.

**Personal API tokens** act as their person, never above their role; a read-only one acts as a
viewer. No token can manage accounts, invitations or tokens.

**Agent tokens** act as the member who made them, and at most as a member, even when that
member is an admin. They work only in the spaces chosen for them (all of that member's, if none is chosen), and cannot delete issues or
spaces, clear a board, change statuses, settings or the team's filters, or touch accounts and
tokens (`agentMayRequest`). A viewer's agent token only reads. They expire (30, 90 or 365 days)
and stop working when their member's account is turned off.

**Connecting an agent with a line.** Its link gives a token like those, once and within 30 minutes. Until then,
whoever has the line can connect an agent in the name of its member, so keep it to yourself. The screen that gave it
shows which agent used it, and *Disconnect it* ends every token that link gave. The command sends the code of the link
only to the Prism in it, never prints the token, and keeps it in a file that only its user can read.

**Calls to agents.** A member can have Prism call an address when someone answers an agent of theirs
([webhooks](docs/endpoints.md#agent-webhooks)). Only signed in, never with a token. So that it does not reach
what they cannot, Prism calls only public `https` addresses, checked again on every call, follows no redirect,
and shows of the answer just its status. A public address of its own machine is as public as any other.
Whoever runs the server can add hosts of its own network in `PRISM_WEBHOOK_HOSTS`: any member can then have
Prism call them. A call carries the key of the issue, the name of the space and who answered, not what was
written. The key it signs with is kept as it is in the database, since it has to be sent; it opens nothing in
Prism.

**Notifications.** Prism tells the iPhone of a person what waits for them, if they turn it on there. It calls
only addresses of Apple (`*.push.apple.com`), under the same rules as the calls to agents. The question, or the
title of the issue, travels encrypted for that phone: Apple cannot read it. The phone may show it while locked:
its settings can hide it. A phone goes with its session, and whoever signs in next on one where they were
allowed gets their own. The key that signs is in `<dataDir>/push-key`, readable only by the user that runs
Prism, and not in the database: a copy of the database cannot write to anyone's phone. A copy of the whole
directory can.

**The harness is declared, not verified.** An agent token says which harness it is for because
its member said so. The member is what the token guarantees; the harness and the model shown on
a card are what the member and the agent declared.

**GitHub.** Prism asks `api.github.com` for the pull requests that issues were handed in with: always with
`GET`, and never the address in an issue, of which it only uses the owner, the repository and the number. The
optional key (`PRISM_GITHUB_TOKEN`) goes to that address alone, is in no answer or log, and is not inherited by the
programs Prism starts. Like any variable, other programs of the same user can see it in the environment Prism was
started with. It reads for everyone: whoever can hand in an issue can see the pull requests that key
can read, so give it only the repositories of this Prism, and only to read.

**Text written by people is untrusted input.** Issue titles, descriptions and comments reach
agents as they are. Only the legacy agent executor (off by default, `PRISM_EXECUTOR=1`, removed
in 2.1) wraps that text as untrusted in its prompts; an agent working from its own harness reads
it through the MCP server or the API without that marking, and should treat it as untrusted.
