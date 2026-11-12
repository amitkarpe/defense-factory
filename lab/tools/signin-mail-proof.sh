#!/bin/bash
# Goal 28 (Issue #166): proof that the sign-up mail really arrives. One person signs up in the Cognito pool, the verification code is read from the
# e-mail's AgentMail inbox, the person confirms, signs in through the bridge, and the profile shows them. Then the password is reset the same way.
# Needs: `lab/lab.sh signin up` done (the client id file), AGENTMAIL_API_KEY in ~/.config/defense-factory/agentmail.env (sourced here, never printed),
# and an inbox of that account (lab/README.md lists the test inboxes). Not part of ./ci.sh: it uses real AWS and real mail.
#   lab/tools/signin-mail-proof.sh df-analyst-1@agentmail.to "Analyst One"        (the password is made here and never printed or saved)
set -uo pipefail
INBOX="${1:?Usage: signin-mail-proof.sh <inbox address> <name on the people list>}"; NAME="${2:?name}"
[[ "$INBOX" =~ ^[a-z0-9._-]+@agentmail\.to$ ]] || { echo "STOP: the e-mail must be an AgentMail inbox of this project." >&2; exit 1; }
set -a; . "${DF_AGENTMAIL_ENV:-$HOME/.config/defense-factory/agentmail.env}"; set +a
[ -n "${AGENTMAIL_API_KEY:-}" ] || { echo "STOP: AGENTMAIL_API_KEY is not set in the agentmail.env file." >&2; exit 1; }
COGNITO_FILE="${DF_COGNITO_FILE:-$HOME/.config/defense-factory/cognito.json}"
CID="$(jq -r .clientId "$COGNITO_FILE")"; REGION="$(jq -r .region "$COGNITO_FILE")"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
D="$(mktemp -d)"; BR=""
trap '[ -z "$BR" ] || kill "$BR" 2>/dev/null; rm -rf "$D"' EXIT
say() { echo "$(TZ=Asia/Singapore date +%H:%M:%S) SGT $*"; }
# The passwords of this script are random one-off test values on a lab pool. They go in aws arguments (so `ps` could show them for a moment); that is accepted here.
cog() { aws cognito-idp "$@" --no-sign-request --region "$REGION" --output json; }
am() { curl -sS -H "Authorization: Bearer $AGENTMAIL_API_KEY" "https://api.agentmail.to/v0/inboxes/$INBOX/$1"; }
PW="Aa1-$(openssl rand -hex 10)"; NEWPW="Bb2-$(openssl rand -hex 10)"

# The newest mail with a 6-digit code that came after $1 (an ISO time). Waits up to 3 minutes.
code_after() {
  local since="$1" id txt c
  for _ in $(seq 1 36); do
    id="$(am 'messages?limit=10' | jq -r --arg s "$since" '[.messages[]? | select(.created_at > $s)] | sort_by(.created_at) | last | .message_id // empty')"
    if [ -n "$id" ]; then
      txt="$(am "messages/$(jq -rn --arg i "$id" '$i|@uri')" | jq -r '[.extracted_html, .extracted_text, .text, .preview] | map(select(.)) | join(" ")')"
      c="$(printf '%s' "$txt" | grep -Eo 'code is [0-9]{6}' | grep -Eo '[0-9]{6}' | head -1)"
      [ -z "$c" ] || { echo "$c"; return 0; }
    fi
    sleep 5
  done
  return 1
}

# The inbox may hold an older account of this e-mail from an earlier run: start from a clean sign-up only.
say "sign-up of $INBOX"
T0="$(date -u +%Y-%m-%dT%H:%M:%S.000Z)"
cog sign-up --client-id "$CID" --username "$INBOX" --password "$PW" --user-attributes "Name=email,Value=$INBOX" > /dev/null || { echo "STOP: the sign-up was not accepted." >&2; exit 1; }
CODE="$(code_after "$T0")" || { echo "STOP: no verification mail arrived in 3 minutes." >&2; exit 1; }
say "verification mail arrived; a 6-digit code was read from the inbox (not printed)"
cog confirm-sign-up --client-id "$CID" --username "$INBOX" --confirmation-code "$CODE" > /dev/null || { echo "STOP: the code was not accepted." >&2; exit 1; }
say "e-mail confirmed"

# The bridge, with a people list that holds this person, and the real client id file.
SB=4697
echo "{\"people\":[{\"name\":\"$NAME\",\"role\":\"ops\",\"email\":\"$INBOX\"}]}" > "$D/people.json"
(cd "$ROOT" && AWS_PROFILE=df-no-aws AWS_CONFIG_FILE=/dev/null AWS_SHARED_CREDENTIALS_FILE=/dev/null DF_PAGE_PORT=4696 DF_BRIDGE_PORT=$SB DF_PEOPLE_FILE="$D/people.json" DF_PASSKEY_FILE="$D/passkeys.json" DF_LEDGER_FILE="$D/ledger.jsonl" DF_COGNITO_FILE="$COGNITO_FILE" exec node bridge/server.ts > "$D/bridge.log" 2>&1) & BR=$!
for _ in $(seq 1 30); do curl -fs -o /dev/null -H "host: localhost:$SB" "127.0.0.1:$SB/api/people" && break; sleep 1; done
post() { curl -s -o "$D/out.json" -w '%{http_code}' -H "host: localhost:$SB" -H 'x-defense-factory: page' -H 'content-type: application/json' ${3:+-H "x-df-session: $3"} -d "$2" "127.0.0.1:$SB$1"; }
field() { jq -r --arg k "$1" '.[$k] // ""' "$D/out.json"; }
c="$(post /api/signin/password "$(jq -n --arg e "$INBOX" --arg p "$PW" '{email:$e,password:$p}')")"; TOK="$(field token)"
say "sign-in through the bridge: HTTP $c, name=$(field name), role=$(field role), method=$(field method)"
[ "$c" = 200 ] || exit 1
c="$(post /api/signin/me '{}' "$TOK")"; say "profile: HTTP $c, name=$(field name), email=$(field email), method=$(field method)"
[ "$c" = 200 ] && [ "$(field name)" = "$NAME" ] || { echo "FAIL: the profile does not show $NAME." >&2; exit 1; }

# Password reset by mail code.
say "password reset"
T1="$(date -u +%Y-%m-%dT%H:%M:%S.000Z)"
cog forgot-password --client-id "$CID" --username "$INBOX" > /dev/null || { echo "STOP: the reset was not accepted." >&2; exit 1; }
CODE="$(code_after "$T1")" || { echo "STOP: no reset mail arrived in 3 minutes." >&2; exit 1; }
say "reset mail arrived; code read (not printed)"
cog confirm-forgot-password --client-id "$CID" --username "$INBOX" --confirmation-code "$CODE" --password "$NEWPW" > /dev/null || { echo "STOP: the reset code was not accepted." >&2; exit 1; }
c="$(post /api/signin/password "$(jq -n --arg e "$INBOX" --arg p "$PW" '{email:$e,password:$p}')")"; say "old password after the reset: HTTP $c (want 401)"
[ "$c" = 401 ] || { echo "FAIL: the old password still works after the reset (HTTP $c)." >&2; exit 1; }
c="$(post /api/signin/password "$(jq -n --arg e "$INBOX" --arg p "$NEWPW" '{email:$e,password:$p}')")"; say "new password after the reset: HTTP $c, name=$(field name) (want 200)"
[ "$c" = 200 ] && [ "$(field name)" = "$NAME" ] || { echo "FAIL: the new password does not sign $NAME in." >&2; exit 1; }
say "done"
