// A fake Amazon Cognito for the tests (Goal 28, Issue #166): it answers InitiateAuth the way Cognito does, for a list of e-mail/password pairs.
// It makes no AWS call and holds no secret: the passwords are test values. Used by the unit tests (as a module) and by ci.sh (as a program).
//   FAKE_COGNITO_PORT=4494 FAKE_COGNITO_CLIENT=fakeclient0000 FAKE_COGNITO_USERS='{"a@example.test":"Test-pass-1234"}' node lab/tools/fake-cognito.ts
import { createServer, type Server } from "node:http";
import { fileURLToPath } from "node:url";

const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");

export function startFakeCognito(users: Record<string, string>, clientId: string, port = 0): Promise<{ server: Server; url: string }> {
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => {
      const send = (status: number, body: object) => { res.writeHead(status, { "content-type": "application/x-amz-json-1.1" }); res.end(JSON.stringify(body)); };
      let b: { ClientId?: string; AuthParameters?: { USERNAME?: string; PASSWORD?: string } } = {};
      try { b = JSON.parse(raw); } catch { return send(400, { __type: "SerializationException" }); }
      if (req.headers["x-amz-target"] !== "AWSCognitoIdentityProviderService.InitiateAuth" || b.ClientId !== clientId) return send(400, { __type: "ResourceNotFoundException" });
      const mail = String(b.AuthParameters?.USERNAME ?? ""); // exact, like the real pool: the bridge must send the e-mail in lower case (Issue #181 L1)
      if (!Object.hasOwn(users, mail) || users[mail] !== b.AuthParameters?.PASSWORD) return send(400, { __type: "NotAuthorizedException", message: "Incorrect username or password." });
      const claims = { sub: "sub-" + mail, email: mail, email_verified: true, aud: clientId, token_use: "id", exp: Math.floor(Date.now() / 1000) + 3600 };
      send(200, { AuthenticationResult: { IdToken: `${part({ alg: "none" })}.${part(claims)}.x`, TokenType: "Bearer", ExpiresIn: 3600 } });
    });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ server, url: `http://127.0.0.1:${(server.address() as { port: number }).port}/` })));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await startFakeCognito(JSON.parse(process.env.FAKE_COGNITO_USERS ?? "{}"), process.env.FAKE_COGNITO_CLIENT ?? "fakeclient0000", Number(process.env.FAKE_COGNITO_PORT ?? 0));
  console.log(`fake Cognito at ${url}`);
}
