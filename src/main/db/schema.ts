import Database from 'better-sqlite3'

type DB = Database.Database

// Each entry migrates from version i to i + 1. Append only; never edit a released one.
const MIGRATIONS: string[] = [
  `
  CREATE TABLE ingredients (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    category TEXT NOT NULL DEFAULT '',
    unit_type TEXT NOT NULL CHECK (unit_type IN ('weight','volume','piece')),
    price_per_base_unit REAL NOT NULL DEFAULT 0,
    supplier TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE invoices (
    id INTEGER PRIMARY KEY,
    filename TEXT NOT NULL,
    supplier TEXT NOT NULL DEFAULT '',
    invoice_date TEXT NOT NULL DEFAULT '',
    imported_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE price_history (
    id INTEGER PRIMARY KEY,
    ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
    price REAL NOT NULL,
    qty REAL NOT NULL,
    unit TEXT NOT NULL,
    price_per_base_unit REAL NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('manuale','fattura')),
    invoice_id INTEGER REFERENCES invoices(id) ON DELETE SET NULL,
    date TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX idx_price_history_ingredient ON price_history(ingredient_id, id);
  CREATE TABLE recipes (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    category TEXT NOT NULL DEFAULT '',
    portions REAL NOT NULL DEFAULT 1,
    selling_price REAL NOT NULL DEFAULT 0,
    vat_rate REAL NOT NULL DEFAULT 10,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE recipe_items (
    id INTEGER PRIMARY KEY,
    recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE RESTRICT,
    quantity REAL NOT NULL,
    unit TEXT NOT NULL,
    waste_pct REAL NOT NULL DEFAULT 0,
    position INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX idx_recipe_items_recipe ON recipe_items(recipe_id);
  CREATE INDEX idx_recipe_items_ingredient ON recipe_items(ingredient_id);
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  INSERT INTO settings (key, value) VALUES ('vat_rate', '10'), ('target_food_cost', '30');
  `
]

export function openDatabase(file: string): DB {
  const db = new Database(file)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  migrate(db)
  return db
}

export function migrate(db: DB): void {
  const version = db.pragma('user_version', { simple: true }) as number
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[v])
      db.pragma(`user_version = ${v + 1}`)
    })()
  }
}
