// Fills an EMPTY database with the starter catalogue. Does nothing if any product or setting exists.
import { prisma, seedIfEmpty } from './db.js';

const seeded = await seedIfEmpty({ withDemoOrders: process.argv.includes('--demo-orders') });
console.log(seeded ? 'Starter data inserted.' : 'Database already has data — nothing changed.');
await prisma.$disconnect();
