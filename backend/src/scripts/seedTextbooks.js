require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { connectDB, disconnectDB, getDbMode } = require('../config/db');
const User = require('../models/User');
const Textbook = require('../models/Textbook');
const TextbookProcessingJob = require('../models/TextbookProcessingJob');
const {
  validateAndFetchPdfUrl,
  computeSha256,
  savePrivatePdf,
} = require('../services/textbookSecurityService');
const { runTextbookIngestion } = require('../services/textbookIngestionService');

const DATA_PATH = path.resolve(__dirname, 'seedTextbooks.data.json');

function parseArgs(argv) {
  const args = new Set(argv);
  const adminIdx = argv.indexOf('--admin-email');
  const adminEmail =
    (adminIdx !== -1 && argv[adminIdx + 1] ? argv[adminIdx + 1] : process.env.SEED_ADMIN_EMAIL || '').trim();
  return {
    dryRun: args.has('--dry-run'),
    allowMemory: args.has('--allow-memory'),
    adminEmail,
  };
}

function isPlaceholderOrEmptyUrl(url) {
  const raw = String(url || '').trim().toLowerCase();
  if (!raw) return true;
  return raw.includes('example.edu') || raw.includes('example.com') || raw.includes('replace-with-real');
}

async function run() {
  const { dryRun, allowMemory, adminEmail } = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(DATA_PATH)) {
    console.error(`Missing data file: ${DATA_PATH}`);
    process.exit(1);
  }

  const rawList = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const entries = Array.isArray(rawList) ? rawList : [];

  await connectDB();
  const mode = getDbMode();
  console.log(`Connected DB mode: ${mode}`);

  if (mode === 'in-memory-fallback' && !allowMemory) {
    console.error('Refusing to seed into in-memory-fallback. Set MONGODB_URI in backend/.env or pass --allow-memory.');
    await disconnectDB();
    process.exit(1);
  }

  const validEntries = entries.filter((item) => {
    if (!item || !item.title || !item.subject || isPlaceholderOrEmptyUrl(item.sourceUrl)) {
      console.log(`Skipping empty or placeholder entry: ${item?.title || '(untitled)'}`);
      return false;
    }
    return true;
  });

  if (validEntries.length === 0) {
    console.log('No valid textbook URLs found in seedTextbooks.data.json. Nothing to seed.');
    await disconnectDB();
    return;
  }

  const adminQuery = adminEmail ? { email: adminEmail.toLowerCase(), role: 'admin' } : { role: 'admin' };
  const adminUser = await User.findOne(adminQuery);
  if (!adminUser) {
    console.error(
      `No admin user found in users collection${adminEmail ? ` matching ${adminEmail}` : ''}. Create an admin user or pass --admin-email <email>.`
    );
    await disconnectDB();
    process.exit(1);
  }

  for (const item of validEntries) {
    const sourceUrl = String(item.sourceUrl).trim();
    const existingByUrl = await Textbook.findOne({ sourceUrl, approvalStatus: { $ne: 'rejected' } });
    if (existingByUrl) {
      console.log(`Skipping duplicate sourceUrl: ${sourceUrl}`);
      continue;
    }

    if (dryRun) {
      console.log(`[DRY RUN] Would fetch, validate, save, and queue ingestion for: "${item.title}" (${sourceUrl})`);
      continue;
    }

    try {
      console.log(`Fetching & validating PDF: ${sourceUrl}`);
      const { buffer, finalUrl } = await validateAndFetchPdfUrl(sourceUrl);
      const fileHash = computeSha256(buffer);

      const existingByHash = await Textbook.findOne({ fileHash, approvalStatus: { $ne: 'rejected' } });
      if (existingByHash) {
        console.log(`Skipping duplicate fileHash (${fileHash.slice(0, 12)}...): "${existingByHash.title}"`);
        continue;
      }

      const storageKey = savePrivatePdf(buffer, fileHash);
      const textbook = await Textbook.create({
        title: String(item.title).trim(),
        authors: Array.isArray(item.authors) ? item.authors.map(String) : [],
        edition: String(item.edition || '1st Edition').trim(),
        isbn: String(item.isbn || '').trim(),
        publisher: String(item.publisher || '').trim(),
        publicationYear: item.publicationYear ? Number(item.publicationYear) : undefined,
        subject: String(item.subject).trim(),
        branch: String(item.branch || 'General').trim(),
        universityRelevance: String(item.universityRelevance || '').trim(),
        sourceType: 'url',
        sourceUrl: finalUrl,
        originalFileName: finalUrl.split('/').pop()?.split('?')[0] || 'textbook.pdf',
        storageKey,
        fileHash,
        fileSizeBytes: buffer.length,
        licenseType: item.licenseType || 'open_access',
        accessLevel: item.accessLevel || 'public_indexed',
        contributorId: adminUser._id,
        contributorRole: 'admin',
        approvalStatus: 'approved',
        approvedBy: adminUser._id,
        approvedAt: new Date(),
        isPublished: false,
      });

      const job = await TextbookProcessingJob.create({
        textbookId: textbook._id,
        triggeredBy: adminUser._id,
        status: 'queued',
        progress: 5,
        logs: [{ at: new Date(), level: 'info', message: 'Seed job queued.' }],
      });

      await runTextbookIngestion(textbook._id, job._id, buffer);
      console.log(`Seeded & indexed "${textbook.title}" (job: ${job._id})`);
    } catch (err) {
      console.error(`Failed seeding "${item.title}":`, err.message);
    }
  }

  await disconnectDB();
}

run().catch(async (err) => {
  console.error('seedTextbooks error:', err);
  await disconnectDB().catch(() => {});
  process.exit(1);
});
