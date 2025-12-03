import dotenv from "dotenv";
import fs from "fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import cookieSession from "cookie-session";
import { google } from "googleapis";

// setup env + __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, "../.env") });

const SCOPES = ["https://www.googleapis.com/auth/calendar"];

// Use relative path for db.json
const dbPath = path.join(__dirname, "db.json");

function readDB() {
  const data = fs.readFileSync(dbPath, "utf-8");
  return JSON.parse(data);
}

function writeDB(data) {
  fs.writeFileSync(dbPath, JSON.stringify(data, null, 2));
}

// helper functions with times
function timeToMinutes(timeStr) {
  const [h, m] = timeStr.split(":").map(Number);
  return h * 60 + m;
}

function timesOverlap(start1, end1, start2, end2) {
  const s1 = timeToMinutes(start1);
  const e1 = timeToMinutes(end1);
  const s2 = timeToMinutes(start2);
  const e2 = timeToMinutes(end2);

  return s1 < e2 && s2 < e1;
}

const app = express();

app.use(
  cors({
    origin: "http://localhost:5173",
    credentials: true,
  })
);
app.use(express.json());
app.use(
  cookieSession({
    name: "sb_sess",
    keys: [process.env.SESSION_SECRET || "dev-secret"],
    httpOnly: true,
    sameSite: "lax",
    secure: false, 
  })
);

const oauth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.GOOGLE_REDIRECT
);

// basic routes
app.get("/", (_req, res) => {
  res.send("Study Buddy API is running. Try /api/health");
});

app.get("/api/health", (_req, res) => res.json({ ok: true }));

// get all users
app.get("/api/users", (_req, res) => {
  const db = readDB();
  res.json(db.users);
});

// add/update user data (NO PASSWORD - Firebase handles auth)
app.post("/api/users", (req, res) => {
  const db = readDB();
  const { email, classes, availability } = req.body;

  if (!email) {
    return res.status(400).json({ error: "Email required." });
  }

  // Check if user exists
  const existingUserIndex = db.users.findIndex((u) => u.email === email);
  
  if (existingUserIndex >= 0) {
    // Update existing user
    db.users[existingUserIndex] = { 
      email, 
      classes: classes || db.users[existingUserIndex].classes || [], 
      availability: availability || db.users[existingUserIndex].availability || [] 
    };
  } else {
    // Add new user
    db.users.push({ email, classes: classes || [], availability: availability || [] });
  }
  
  writeDB(db);
  res.status(201).json({ message: "User data saved successfully!" });
});

// get specific user data
app.get("/api/users/:email", (req, res) => {
  const db = readDB();
  const { email } = req.params;
  
  const user = db.users.find((u) => u.email === email);
  
  if (!user) {
    return res.status(404).json({ error: "User not found." });
  }
  
  res.json(user);
});

// match users in same class + overlapping time
app.post("/api/match", (req, res) => {
  const db = readDB();
  const { className, day, start, end } = req.body;

  const matches = db.users.filter(
    (u) =>
      Array.isArray(u.classes) &&
      u.classes.includes(className) &&
      Array.isArray(u.availability) &&
      u.availability.some(
        (a) =>
          a.day === day &&
          // not disjoint → there's overlap
          !(a.end <= start || a.start >= end)
      )
  );

  res.json({ matches });
});

// Google OAuth + Calendar routes

// 1) send user to Google with WRITE scope
app.get("/auth/google", (_req, res) => {
  const url = oauth2Client.generateAuthUrl({
    access_type: "offline",
    scope: SCOPES,
    prompt: "consent",
    include_granted_scopes: true,
  });
  res.redirect(url);
});

// 2) callback
app.get("/auth/google/callback", async (req, res) => {
  try {
    const { code } = req.query;
    if (!code) throw new Error("Missing code");
    const { tokens } = await oauth2Client.getToken(String(code));
    req.session.tokens = tokens;
    res.redirect("http://localhost:5173/");
  } catch (e) {
    console.error("OAuth callback error:", e.response?.data || e.message || e);
    res.status(500).send("Auth error");
  }
});

// 3) list events
app.get("/api/calendar/events", async (req, res) => {
  try {
    const tokens = req.session?.tokens;
    if (!tokens) return res.status(401).json({ error: "Not connected" });

    oauth2Client.setCredentials(tokens);
    const calendar = google.calendar({ version: "v3", auth: oauth2Client });

    const resp = await calendar.events.list({
      calendarId: "primary",
      timeMin: new Date().toISOString(),
      maxResults: 10,
      singleEvents: true,
      orderBy: "startTime",
    });

    // refresh session tokens if Google gave us new ones
    const newCreds = oauth2Client.credentials;
    if (newCreds && (newCreds.access_token || newCreds.refresh_token)) {
      req.session.tokens = { ...tokens, ...newCreds };
    }

    res.json(resp.data.items || []);
  } catch (e) {
    console.error("Events error:", e.response?.data || e.message || e);
    res.status(500).json({ error: "Google error" });
  }
});

// 4) create event
app.post("/api/calendar/events", async (req, res) => {
  try {
    const tokens = req.session?.tokens;
    if (!tokens) {
      return res.status(401).json({ error: "Not connected" });
    }

    oauth2Client.setCredentials(tokens);
    const calendar = google.calendar({ version: "v3", auth: oauth2Client });

    const { summary, start, end } = req.body;
    if (!summary || !start || !end) {
      return res.status(400).json({ error: "Missing summary/start/end" });
    }

    const resp = await calendar.events.insert({
      calendarId: "primary",
      requestBody: {
        summary,
        start: {
          dateTime: start,
          timeZone: "America/New_York",
        },
        end: {
          dateTime: end,
          timeZone: "America/New_York",
        },
      },
    });

    res.json(resp.data);
  } catch (e) {
    console.error("Create event error:", e.response?.data || e.message || e);
    res.status(500).json({ error: "Failed to create event" });
  }
});

app.post("/api/calendar/disconnect", (req, res) => {
  req.session = null;
  res.json({ ok: true });
});

// 5) debug
app.get("/api/debug/session", (req, res) => {
  const t = req.session?.tokens || {};
  res.json({
    hasTokens: !!t.access_token || !!t.refresh_token,
    scope: t.scope,
    expiry_date: t.expiry_date,
  });
});

// GROUPS FUNCTIONALITY

// 6) get public groups
app.get("/api/groups", (_req, res) => {
  const db = readDB();
  const groups = db.groups || [];
  res.json(groups.filter((g) => g.public !== false)); // default: public
});

// 7) create new group
app.post("/api/groups", (req, res) => {
  const db = readDB();
  const { name, className, day, start, end, ownerEmail, public: isPublic = true } = req.body;

  if (!name || !className || !day || !start || !end || !ownerEmail) {
    return res.status(400).json({ error: "Missing required fields." });
  }

  if (!Array.isArray(db.groups)) db.groups = [];

  const newGroup = {
    id: "grp_" + Date.now(), // simple unique id
    name,
    className,
    day,
    start,
    end,
    ownerEmail,
    members: [ownerEmail],
    public: isPublic,
    createdAt: new Date().toISOString()
  };

  db.groups.push(newGroup);
  writeDB(db);

  res.status(201).json(newGroup);
});

// 8) join a group
app.post("/api/groups/:id/join", (req, res) => {
  const db = readDB();
  const { email } = req.body;
  const { id } = req.params;

  if (!email) {
    return res.status(400).json({ error: "Email required to join group." });
  }

  const groups = db.groups || [];
  const group = groups.find((g) => g.id === id);

  if (!group) {
    return res.status(404).json({ error: "Group not found." });
  }

  if (!group.public) {
    return res.status(403).json({ error: "This group is not public." });
  }

  if (!Array.isArray(group.members)) group.members = [];
  if (!group.members.includes(email)) {
    group.members.push(email);
    writeDB(db);
  }

  res.json(group);
});

// 9) suggest groups based on user's classes and availability
app.post("/api/groups/suggest", (req, res) => {
  const db = readDB();
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ error: "Email is required." });
  }

  const user = db.users?.find((u) => u.email === email);
  if (!user) {
    return res.status(404).json({ error: "User not found." });
  }

  const userClasses = user.classes || [];
  const userAvailability = user.availability || [];
  const groups = db.groups || [];

  // only PUBLIC groups that match class and time
  const suggestions = groups.filter((group) => {
    if (group.public === false) return false;

    const classMatches = userClasses.some(
      (c) => c.toLowerCase().trim() === String(group.className || "").toLowerCase().trim()
    );
    if (!classMatches) return false;

    return userAvailability.some((slot) => {
      if (!slot || !slot.day || !slot.start || !slot.end) return false;
      if (slot.day !== group.day) return false;
      return timesOverlap(slot.start, slot.end, group.start, group.end);
    });
  });

  res.json(suggestions);
});

// start server
const PORT = process.env.PORT || 5050;
app.listen(PORT, () => console.log(`API → http://localhost:${PORT}`));
