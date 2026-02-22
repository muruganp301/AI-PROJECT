import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import Database from "better-sqlite3";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let db: any;
try {
  db = new Database("database.sqlite");
} catch (e) {
  console.error("Failed to initialize database, using in-memory:", e);
  db = new Database(":memory:");
}

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE,
    password TEXT,
    role TEXT DEFAULT 'user'
  );

  CREATE TABLE IF NOT EXISTS remedies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    skin_type TEXT,
    problem TEXT,
    remedy_name TEXT,
    description TEXT,
    ingredients TEXT,
    instructions TEXT
  );

  CREATE TABLE IF NOT EXISTS analysis_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    skin_type TEXT,
    problems TEXT,
    remedy_id INTEGER,
    confidence REAL,
    image TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

// Migration: Add confidence column if it doesn't exist
try {
  db.exec("ALTER TABLE analysis_history ADD COLUMN confidence REAL");
} catch (e) {
  // Column likely already exists
}

// Migration: Add image column if it doesn't exist
try {
  db.exec("ALTER TABLE analysis_history ADD COLUMN image TEXT");
} catch (e) {
  // Column likely already exists
}

// Seed initial remedies if empty
const remedyCount = db.prepare("SELECT COUNT(*) as count FROM remedies").get() as { count: number };
if (remedyCount.count === 0) {
  const insertRemedy = db.prepare(`
    INSERT INTO remedies (skin_type, problem, remedy_name, description, ingredients, instructions)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const initialRemedies = [
    ['Oily', 'Acne', 'Neem & Turmeric Mask', 'Powerful antibacterial mask for active acne.', 'Neem leaves, Turmeric powder, Water', 'Grind neem leaves, add a pinch of turmeric, apply for 15 mins.'],
    ['Dry', 'Dryness', 'Honey & Avocado Pack', 'Deeply moisturizing and nourishing.', 'Ripe avocado, Organic honey', 'Mash avocado, mix with honey, apply for 20 mins.'],
    ['Normal', 'Dullness', 'Papaya Glow Mask', 'Natural exfoliation for brighter skin.', 'Ripe papaya pulp', 'Apply mashed papaya for 15 mins, rinse with lukewarm water.'],
    ['Combination', 'Oiliness', 'Multani Mitti (Fuller\'s Earth)', 'Balances oil production in the T-zone.', 'Multani mitti, Rose water', 'Mix into paste, apply to oily areas, wash when dry.'],
    ['All', 'Dark Spots', 'Lemon & Potato Juice', 'Natural bleaching agent for pigmentation.', 'Potato juice, Lemon juice', 'Mix equal parts, dab on spots with cotton, leave for 10 mins.']
  ];

  for (const r of initialRemedies) {
    insertRemedy.run(...r);
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '10mb' }));

  // API Routes
  app.post("/api/auth/register", (req, res) => {
    const { username, password } = req.body;
    try {
      const stmt = db.prepare("INSERT INTO users (username, password) VALUES (?, ?)");
      const result = stmt.run(username, password);
      res.json({ id: result.lastInsertRowid, username });
    } catch (e) {
      res.status(400).json({ error: "Username already exists" });
    }
  });

  app.post("/api/auth/login", (req, res) => {
    const { username, password } = req.body;
    const user = db.prepare("SELECT * FROM users WHERE username = ? AND password = ?").get(username, password) as any;
    if (user) {
      res.json({ id: user.id, username: user.username, role: user.role });
    } else {
      res.status(401).json({ error: "Invalid credentials" });
    }
  });

  app.get("/api/remedies", (req, res) => {
    const remedies = db.prepare("SELECT * FROM remedies").all();
    res.json(remedies);
  });

  app.get("/api/history/:userId", (req, res) => {
    const history = db.prepare(`
      SELECT h.*, r.remedy_name 
      FROM analysis_history h 
      LEFT JOIN remedies r ON h.remedy_id = r.id 
      WHERE h.user_id = ? 
      ORDER BY h.created_at DESC
    `).all(req.params.userId);
    res.json(history);
  });

  app.post("/api/history", (req, res) => {
    const { userId, skinType, problems, remedyId, confidence, image } = req.body;
    const stmt = db.prepare("INSERT INTO analysis_history (user_id, skin_type, problems, remedy_id, confidence, image) VALUES (?, ?, ?, ?, ?, ?)");
    stmt.run(userId, skinType, problems, remedyId, confidence, image);
    res.json({ success: true });
  });

  app.put("/api/users/:id", (req, res) => {
    const { username, password } = req.body;
    const userId = req.params.id;
    try {
      if (password) {
        const stmt = db.prepare("UPDATE users SET username = ?, password = ? WHERE id = ?");
        stmt.run(username, password, userId);
      } else {
        const stmt = db.prepare("UPDATE users SET username = ? WHERE id = ?");
        stmt.run(username, userId);
      }
      res.json({ success: true, username });
    } catch (e) {
      res.status(400).json({ error: "Username already exists" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    try {
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
    } catch (e) {
      console.error("Vite middleware failed to start:", e);
    }
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
