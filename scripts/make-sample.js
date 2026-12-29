// Writes samples/demo_flight.csv from the same generator the app uses.
import { writeFileSync, mkdirSync } from 'node:fs';
import { makeDemoCSV } from '../renderer/demo.js';
mkdirSync('samples', { recursive: true });
writeFileSync('samples/demo_flight.csv', makeDemoCSV());
console.log('Wrote samples/demo_flight.csv');
