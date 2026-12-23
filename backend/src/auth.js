// Optional admin sign-in with one password, set as ADMIN_PASSWORD on the
// server. Without it the admin pages are open, as the assignment asks for no
// login. Signing in returns a token signed with a key made from the password,
// so changing the password signs everyone out.
const crypto = require("crypto");

const TOKEN_DAYS = 7;
const MAX_ATTEMPTS = 10; // wrong passwords allowed per address...
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000; // ...in this many milliseconds

function adminPassword() {
  return process.env.ADMIN_PASSWORD || "";
}

function signingKey() {
  return crypto
    .createHash("sha256")
    .update(`admin-session:${adminPassword()}`)
    .digest();
}

function sameText(a, b) {
  // Compare hashes so the time taken doesn't reveal the password
  const hashA = crypto.createHash("sha256").update(String(a)).digest();
  const hashB = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function signature(body) {
  return crypto.createHmac("sha256", signingKey()).update(body).digest("base64url");
}

function createToken() {
  const expires = Date.now() + TOKEN_DAYS * 24 * 60 * 60 * 1000;
  const body = Buffer.from(JSON.stringify({ expires })).toString("base64url");
  return { token: `${body}.${signature(body)}`, expires };
}

function isValidToken(token) {
  if (!adminPassword() || typeof token !== "string") return false;
  const [body, sig] = token.split(".");
  if (!body || !sig) return false;

  const expected = Buffer.from(signature(body));
  const given = Buffer.from(sig);
  if (expected.length !== given.length) return false;
  if (!crypto.timingSafeEqual(expected, given)) return false;

  try {
    const { expires } = JSON.parse(Buffer.from(body, "base64url").toString());
    return typeof expires === "number" && expires > Date.now();
  } catch {
    return false;
  }
}

function tokenFrom(req) {
  const header = req.get("Authorization") || "";
  return header.startsWith("Bearer ") ? header.slice(7) : null;
}

// Wrong attempts per address, kept in memory
const attempts = new Map();

function tooManyAttempts(ip) {
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt < Date.now()) return false;
  return entry.count >= MAX_ATTEMPTS;
}

function recordFailure(ip) {
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt < Date.now()) {
    attempts.set(ip, { count: 1, resetAt: Date.now() + ATTEMPT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function login(req, res) {
  if (!adminPassword()) {
    return res.status(400).json({ message: "No admin password is set" });
  }

  const ip = req.ip || "unknown";
  if (tooManyAttempts(ip)) {
    return res
      .status(429)
      .json({ message: "Too many wrong passwords. Try again in 15 minutes." });
  }

  const { password } = req.body || {};
  if (typeof password !== "string" || !sameText(password, adminPassword())) {
    recordFailure(ip);
    return res.status(401).json({ message: "Wrong password" });
  }

  attempts.delete(ip);
  res.json(createToken());
}

// Lets public booking routes and login through; when a password is set,
// everything else needs a token
function requireAdmin(req, res, next) {
  if (req.path.startsWith("/public/") || req.path === "/auth/login") {
    return next();
  }
  if (!adminPassword()) return next();
  if (!isValidToken(tokenFrom(req))) {
    return res.status(401).json({ message: "Please sign in" });
  }
  next();
}

// Tells the frontend whether to show the sign-in form
function check(req, res) {
  res.json({ required: !!adminPassword() });
}

module.exports = { login, requireAdmin, check, isPasswordSet: () => !!adminPassword() };
