const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');

// Creates a file-backed SQLite database in your project root
const dbPath = process.env.INFO_PANDA_DATABASE_PATH || path.join(__dirname, '../blacklist.sqlite');
const db = new DatabaseSync(dbPath);

// Ensure the economy model's tables exist before the database is exported.
db.exec(`
    CREATE TABLE IF NOT EXISTS economy_accounts (
        userId TEXT NOT NULL,
        guildId TEXT NOT NULL,
        balance INTEGER NOT NULL DEFAULT 0,
        wallet INTEGER NOT NULL DEFAULT 0,
        bank INTEGER NOT NULL DEFAULT 0,
        silverBamboos INTEGER NOT NULL DEFAULT 0,
        tokens INTEGER NOT NULL DEFAULT 0,
        goldenPandaTokens INTEGER NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'coins',
        startingBalance INTEGER NOT NULL DEFAULT 0,
        inventory TEXT NOT NULL DEFAULT '{}',
        activeBuffs TEXT NOT NULL DEFAULT '{}',
        lastClaim TEXT,
        lastWeekly TEXT,
        lastMonthly TEXT,
        PRIMARY KEY (userId, guildId)
    );

    CREATE TABLE IF NOT EXISTS economy_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        userId TEXT NOT NULL,
        guildId TEXT NOT NULL,
        amount INTEGER NOT NULL,
        type TEXT NOT NULL,
        timestamp INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS economy_shop_items (
        guildId TEXT NOT NULL,
        itemId TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        price INTEGER NOT NULL CHECK (price > 0),
        stock INTEGER CHECK (stock IS NULL OR stock >= 0),
        type TEXT NOT NULL DEFAULT 'item',
        roleId TEXT,
        durationHours INTEGER,
        sellPrice INTEGER CHECK (sellPrice IS NULL OR sellPrice >= 0),
        CHECK (
            (type = 'item' AND roleId IS NULL AND durationHours IS NULL)
            OR (type = 'role' AND roleId IS NOT NULL AND durationHours > 0)
        ),
        PRIMARY KEY (guildId, itemId)
    );

    CREATE TABLE IF NOT EXISTS economy_role_purchases (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guildId TEXT NOT NULL,
        userId TEXT NOT NULL,
        itemId TEXT NOT NULL,
        roleId TEXT NOT NULL,
        expiresAt TEXT NOT NULL
    );
`);

db.exec(`
    CREATE INDEX IF NOT EXISTS idx_economy_role_purchases_expiry
    ON economy_role_purchases (expiresAt, guildId, userId, roleId);
`);

const economyColumns = {
    wallet: "INTEGER NOT NULL DEFAULT 0",
    bank: "INTEGER NOT NULL DEFAULT 0",
    silverBamboos: "INTEGER NOT NULL DEFAULT 0",
    tokens: "INTEGER NOT NULL DEFAULT 0",
    goldenPandaTokens: "INTEGER NOT NULL DEFAULT 0",
    currency: "TEXT NOT NULL DEFAULT 'coins'",
    startingBalance: "INTEGER NOT NULL DEFAULT 0",
    inventory: "TEXT NOT NULL DEFAULT '{}'",
    activeBuffs: "TEXT NOT NULL DEFAULT '{}'",
    lastClaim: "TEXT",
    lastWeekly: "TEXT",
    lastMonthly: "TEXT",
};
const existingEconomyColumns = new Set(
    db.prepare('PRAGMA table_info(economy_accounts)').all().map(column => column.name)
);
for (const [name, definition] of Object.entries(economyColumns)) {
    if (!existingEconomyColumns.has(name)) {
        db.exec(`ALTER TABLE economy_accounts ADD COLUMN "${name}" ${definition}`);
    }
}

// Initialize table using db.exec()
db.exec(`
    CREATE TABLE IF NOT EXISTS blacklists (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        userId TEXT,
        guildId TEXT,
        guildName TEXT,
        reason TEXT,
        proof TEXT,
        moderatorId TEXT,
        timestamp INTEGER
    );

    CREATE TABLE IF NOT EXISTS hitter_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        userId TEXT NOT NULL,
        guildId TEXT NOT NULL,
        command TEXT NOT NULL,
        details TEXT,
        timestamp INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS gambling_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        userId TEXT NOT NULL,
        guildId TEXT NOT NULL,
        game TEXT NOT NULL,
        wager INTEGER NOT NULL CHECK (wager > 0),
        payout INTEGER NOT NULL DEFAULT 0 CHECK (payout >= 0),
        result TEXT NOT NULL,
        timestamp INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS no_ping_users (
        userId TEXT NOT NULL,
        guildId TEXT NOT NULL,
        PRIMARY KEY (userId, guildId)
    )
`);

db.exec(`
    CREATE INDEX IF NOT EXISTS idx_gambling_records_user_guild
    ON gambling_records (userId, guildId, timestamp DESC);
`);

db.exec(`
    CREATE INDEX IF NOT EXISTS idx_no_ping_users_guild
    ON no_ping_users (guildId, userId);
`);

module.exports = db;