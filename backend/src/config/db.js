const mongoose = require('mongoose');

let memoryServer = null;
let dbMode = 'unconnected';

async function connectDB() {
  const uri = process.env.MONGODB_URI;
  const allowFallback = process.env.USE_IN_MEMORY_DB_FALLBACK !== 'false';

  if (uri && !uri.includes('<username>') && !uri.includes('your_')) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
      dbMode = 'mongodb-atlas';
      console.log('Connected to MongoDB Atlas / configured MONGODB_URI');
      return { mode: dbMode };
    } catch (err) {
      console.warn('Primary MONGODB_URI connection failed:', err.message);
      if (!allowFallback) throw err;
    }
  }

  if (allowFallback) {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    const memUri = memoryServer.getUri();
    await mongoose.connect(memUri);
    dbMode = 'in-memory-fallback';
    console.log('Connected to local in-memory MongoDB fallback (set MONGODB_URI in .env for MongoDB Atlas)');
    return { mode: dbMode };
  }

  throw new Error('No valid MONGODB_URI configured and in-memory fallback is disabled.');
}

function getDbMode() {
  return dbMode;
}

async function disconnectDB() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

module.exports = { connectDB, getDbMode, disconnectDB };
