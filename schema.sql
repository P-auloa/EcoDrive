CREATE TABLE IF NOT EXISTS fuel_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    odometer REAL NOT NULL,
    gasoline_liters REAL DEFAULT 0,
    ethanol_liters REAL DEFAULT 0,
    price_gasoline REAL DEFAULT 0,
    price_ethanol REAL DEFAULT 0,
    total_cost REAL NOT NULL,
    UNIQUE(date, odometer)
);
