# ClutchBoard emails

Supabase only lets you change its emails after you connect your own email sender
(Authentication > Emails > SMTP Settings). Then paste each file into the matching template.

| Template | Subject | File |
|---|---|---|
| Confirm sign up | Confirm your ClutchBoard account | `confirm.html` |
| Invite user | You’re invited to ClutchBoard | `invite.html` |
| Reset password | Reset your ClutchBoard password | `reset.html` |

Set the sender name to `ClutchBoard`. `{{ .ConfirmationURL }}` is filled in by Supabase; keep it as it is.
