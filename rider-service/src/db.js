const low = require('lowdb');
const FileSync = require('lowdb/adapters/FileSync');
const fs = require('fs');
const path = require('path');

const DB_FILE = process.env.DB_FILE || './data/riders.json';
fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

const adapter = new FileSync(DB_FILE);
const db = low(adapter);

// Document-store style collections (NoSQL-ish), mirroring how a real
// MongoDB deployment would be shaped: two loosely-schema'd collections.
db.defaults({ riders: [], dispatches: [] }).write();

// Seed a couple of demo riders on first run
if (db.get('riders').size().value() === 0) {
  db.get('riders')
    .push(
      { id: 'rider_001', name: 'Miguel Santos', phone: '09171234567', vehicle: 'motorcycle', status: 'AVAILABLE' },
      { id: 'rider_002', name: 'Ana Reyes', phone: '09189876543', vehicle: 'bicycle', status: 'AVAILABLE' }
    )
    .write();
  console.log('[db] Seeded demo riders: rider_001, rider_002');
}

module.exports = db;
