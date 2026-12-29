# PicksArena emails

Supabase only lets you change its emails after you connect your own email sender
(Authentication > Emails > SMTP Settings). Then paste each file into the matching template.

| Template | Subject | File |
|---|---|---|
| Confirm sign up | Confirm your PicksArena account | `confirm.html` |
| Invite user | You’re invited to PicksArena | `invite.html` |
| Reset password | Reset your PicksArena password | `reset.html` |

Set the sender name to `PicksArena`. `{{ .ConfirmationURL }}` is filled in by Supabase; keep it as it is.
