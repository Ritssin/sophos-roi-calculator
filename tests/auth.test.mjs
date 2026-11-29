// Run: node tests/auth.test.mjs  (no dependencies; Node 18+)
import { isAllowedEmail, normaliseEmail, createSession, readSession, signToken, verifyToken, safeEqual, parseCookies, safeNext } from "../src/auth.js";

let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

// 1. Email validation
const allowed = ["jane.doe@sophos.com", "JANE.DOE@SOPHOS.COM", "  jane@Sophos.Com  ", "j+roi@sophos.com", "a_b-c@sophos.com", "jane@sophos.com\n"];
const denied = [
  "", "   ", null, undefined, 42, "jane@gmail.com", "jane@sophos.co", "jane@sophos.co.uk", "jane@sophos.com.evil",
  "jane@sophos.com.evil.com", "jane@evilsophos.com", "jane@uk.sophos.com", "jane@sophos-com.com", "jane@sophos.comm",
  "jane@sophosacom", "jane@@sophos.com", "@sophos.com", "jane@sophos.com@gmail.com", "jane@gmail.com@sophos.com",
  ".jane@sophos.com", "jane.@sophos.com", "ja..ne@sophos.com", "ja ne@sophos.com", "jane@sophos.com\nx@sophos.com", "jane\n@sophos.com",
  "<script>@sophos.com", "jane@sophos。com", "jane@ѕophos.com", "x".repeat(65) + "@sophos.com", "jane@sophos.com.",
];
allowed.forEach((e) => ok(isAllowedEmail(e) === true, "allowed: " + JSON.stringify(e)));
denied.forEach((e) => ok(isAllowedEmail(e) === false, "denied: " + JSON.stringify(e)));
ok(normaliseEmail("  Jane@Sophos.COM ") === "jane@sophos.com", "normaliseEmail trims and lower-cases");

// 2. Signed tokens / sessions
const secret = "s".repeat(48), other = "t".repeat(48);
const now = 1_800_000_000;
const tok = await createSession("Jane@Sophos.com", secret, 3600, now);
ok(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(tok), "session token is base64url body.sig");
const s = await readSession(tok, secret, now + 10);
ok(s && s.email === "jane@sophos.com" && s.exp === now + 3600, "valid session reads back email + expiry");
ok((await readSession(tok, other, now + 10)) === null, "wrong secret rejected");
ok((await readSession(tok, secret, now + 3600)) === null, "expired session rejected");
const [body, sig] = tok.split(".");
const forgedBody = Buffer.from(JSON.stringify({ typ: "s", e: "evil@sophos.com", iat: now, exp: now + 3600 })).toString("base64url");
ok((await readSession(forgedBody + "." + sig, secret, now)) === null, "tampered payload rejected");
ok((await readSession(body + "." + sig.slice(0, -2) + (sig.endsWith("AA") ? "BB" : "AA"), secret, now)) === null, "tampered signature rejected");
ok((await readSession(body, secret, now)) === null, "missing signature rejected");
ok((await readSession("", secret, now)) === null && (await readSession(undefined, secret, now)) === null, "empty token rejected");
ok((await readSession("a.b.c", secret, now)) === null, "3-part token rejected");
const gmailTok = await signToken({ typ: "s", e: "x@gmail.com", iat: now, exp: now + 60 }, secret);
ok((await readSession(gmailTok, secret, now)) === null, "validly signed non-sophos session still rejected");
const adminTok = await signToken({ typ: "a", iat: now, exp: now + 60 }, secret);
ok((await readSession(adminTok, secret, now)) === null, "admin token is not a user session");
ok((await verifyToken(adminTok, secret, now)).typ === "a", "admin token verifies as admin");
let threw = false; try { await signToken({ exp: 1 }, "short"); } catch { threw = true; }
ok(threw, "short secret refused");

// 3. Helpers
ok(await safeEqual("abc", "abc") && !(await safeEqual("abc", "abd")) && !(await safeEqual("", "")), "safeEqual");
const c = parseCookies("a=1; roi_session=x.y; b=2=3");
ok(c.roi_session === "x.y" && c.b === "2=3" && c.a === "1", "parseCookies");
ok(safeNext("/") === "/" && safeNext("/index.html?x=1#y") === "/index.html?x=1#y", "safeNext keeps relative paths");
ok(["//evil.com", "/\\evil.com", "https://evil.com", "evil", "/auth/logout", "/x\r\nSet-Cookie: a=b"].every((n) => safeNext(n) === "/"), "safeNext blocks open redirects");

console.log(fails ? `\n${fails} FAILED` : "\nAll auth tests passed");
process.exit(fails ? 1 : 0);
