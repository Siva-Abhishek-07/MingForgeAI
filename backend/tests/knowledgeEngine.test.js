const assert = require('assert');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../src/models/User');
const Textbook = require('../src/models/Textbook');
const TextbookChapter = require('../src/models/TextbookChapter');
const TextbookChunk = require('../src/models/TextbookChunk');
const {
  verifyPdfSignature,
  assertSafePublicUrl,
} = require('../src/services/textbookSecurityService');
const { computeLocalEmbedding } = require('../src/services/textbookIngestionService');
const { searchApprovedTextbooks } = require('../src/services/knowledgeRetrievalService');

async function run() {
  // 1. Security checks: PDF signature & SSRF protection
  assert.strictEqual(verifyPdfSignature(Buffer.from('%PDF-1.7\n...valid...')).valid, true);
  assert.strictEqual(verifyPdfSignature(Buffer.from('<html>not a pdf</html>')).valid, false);

  for (const unsafeUrl of [
    'http://localhost:5000/secret.pdf',
    'http://127.0.0.1/test.pdf',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.5/internal.pdf',
    'ftp://example.com/file.pdf',
  ]) {
    let blocked = false;
    try {
      await assertSafePublicUrl(unsafeUrl);
    } catch {
      blocked = true;
    }
    assert.strictEqual(blocked, true, `SSRF check must block unsafe URL: ${unsafeUrl}`);
  }

  // 2. Spin up isolated in-memory MongoDB for Knowledge Engine retrieval tests
  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());

  try {
    const admin = await User.create({
      name: 'Admin User',
      email: 'admin@mindforge.ai',
      passwordHash: 'hash',
      role: 'admin',
    });

    const student = await User.create({
      name: 'Student User',
      email: 'student@mindforge.ai',
      passwordHash: 'hash',
      role: 'student',
    });

    // Approved & indexed DBMS textbook
    const dbmsBook = await Textbook.create({
      title: 'Database System Concepts',
      authors: ['Abraham Silberschatz', 'Henry F. Korth', 'S. Sudarshan'],
      edition: '5th Edition',
      subject: 'Database Management Systems',
      branch: 'Computer Science',
      contributorId: admin._id,
      contributorRole: 'admin',
      approvalStatus: 'indexed',
      isPublished: true,
      pageCount: 120,
      chapterCount: 6,
      chunkCount: 6,
    });

    // Pending student submission (MUST NOT be retrieved before admin approval)
    const pendingBook = await Textbook.create({
      title: 'Unapproved Draft Notes',
      authors: ['Student'],
      edition: '1st Edition',
      subject: 'Quantum Computing',
      contributorId: student._id,
      contributorRole: 'student',
      approvalStatus: 'pending_approval',
      isPublished: false,
    });

    const ch = await TextbookChapter.create({
      textbookId: dbmsBook._id,
      chapterNumber: 1,
      title: 'Relational Database Design & Transactions',
      startPage: 10,
      endPage: 95,
    });

    const dbmsPassages = [
      { page: 14, ch: 'Chapter 2: Entity-Relationship Model', text: 'The Entity-Relationship (ER) model uses entity sets, attributes, and relationship sets with mapping cardinalities to design database schemas.' },
      { page: 28, ch: 'Chapter 3: SQL Joins', text: 'SQL Joins combine rows from two or more tables based on a related column: INNER JOIN returns matching rows, LEFT OUTER JOIN preserves unmatched left rows.' },
      { page: 44, ch: 'Chapter 7: Functional Dependencies', text: 'A functional dependency A -> B holds on relation schema R if for any legal tuples t1 and t2, t1[A] = t2[A] implies t1[B] = t2[B].' },
      { page: 56, ch: 'Chapter 7: Normalization', text: 'Normalization decomposes relation schemas into 1NF, 2NF, 3NF, and BCNF to eliminate data redundancy and update anomalies.' },
      { page: 78, ch: 'Chapter 15: ACID Properties', text: 'Transactions must guarantee ACID properties: Atomicity, Consistency, Isolation, and Durability to preserve database integrity.' },
      { page: 92, ch: 'Chapter 12: B+ Trees', text: 'A B+ Tree index is a balanced search tree where all leaf nodes are linked sequentially and contain pointers to data records.' },
    ];

    await TextbookChunk.insertMany(
      dbmsPassages.map((p, idx) => ({
        textbookId: dbmsBook._id,
        chapterId: ch._id,
        bookTitle: dbmsBook.title,
        edition: dbmsBook.edition,
        subject: dbmsBook.subject,
        chapterTitle: p.ch,
        pageNumber: p.page,
        chunkIndex: idx,
        content: p.text,
        embedding: computeLocalEmbedding(`${p.ch} ${p.text}`),
      }))
    );

    // Unapproved chunk that must NEVER be returned
    await TextbookChunk.create({
      textbookId: pendingBook._id,
      chapterId: ch._id,
      bookTitle: pendingBook.title,
      edition: '1st Edition',
      subject: 'Quantum Computing',
      chapterTitle: 'Qubits',
      pageNumber: 1,
      chunkIndex: 0,
      content: 'Quantum entanglement and qubits superposition.',
      embedding: computeLocalEmbedding('Quantum entanglement qubits'),
    });

    // Test all 6 DBMS topics
    const dbmsTopics = [
      { name: 'SQL Joins', expectedPage: 28 },
      { name: 'ER Model', expectedPage: 14 },
      { name: 'Functional Dependencies', expectedPage: 44 },
      { name: 'Normalization', expectedPage: 56 },
      { name: 'ACID Properties', expectedPage: 78 },
      { name: 'B+ Trees', expectedPage: 92 },
    ];

    for (const t of dbmsTopics) {
      const res = await searchApprovedTextbooks({
        subject: 'Database Management Systems',
        topic: t.name,
        subtopic: t.name,
        preferredBooks: ['Database System Concepts'],
      });
      assert.notStrictEqual(res.verificationStatus, 'not_verified', `${t.name} must be verified`);
      assert.strictEqual(res.matchedBook.bookTitle, 'Database System Concepts');
      assert.ok(
        res.passages.some((p) => p.pageNumber === t.expectedPage),
        `${t.name} must cite exact page ${t.expectedPage}`
      );
    }

    // Missing / unapproved topic must return not_verified
    const missingRes = await searchApprovedTextbooks({
      subject: 'Quantum Computing',
      topic: 'Quantum Entanglement',
      subtopic: 'Qubits',
    });
    assert.strictEqual(missingRes.verificationStatus, 'not_verified', 'Unapproved book must not verify topics');
    assert.ok(
      missingRes.missingSupportNote.includes('not sufficiently covered'),
      'Missing topic must return honest coverage message'
    );

    console.log('ALL KNOWLEDGE ENGINE TESTS PASSED (Security, SSRF, 6 DBMS Topics, Missing/Unapproved Handling)');
  } finally {
    await mongoose.disconnect();
    await mongod.stop();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
