import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { VectorStore } from '../src/kernel/rag/vector-store.js';
import type { DocumentChunk } from '../src/types/rag.js';

describe('VectorStore (@lancedb/lancedb)', () => {
  let tmpDir: string;
  let store: VectorStore;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yui-lancedb-test-'));
    store = new VectorStore({
      storePath: tmpDir,
      embeddingDimension: 4,
      embeddingProvider: 'local',
      embeddingModel: 'test-model',
      indexType: 'IVF_FLAT',
      distanceMetric: 'cosine'
    });
    await store.initialize();
  });

  afterEach(async () => {
    await store.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('adds, searches with filters/minScore, counts, and deletes chunks', async () => {
    const chunks: DocumentChunk[] = [
      {
        id: 'chunk-1',
        content: 'Alpha discussion on consciousness',
        embedding: [1, 0, 0, 0],
        chunkIndex: 0,
        totalChunks: 1,
        metadata: {
          source: 'session-1',
          sourceType: 'session-history',
          sessionId: 'session-1',
          agentId: 'eiro-001',
          createdAt: new Date('2026-12-01T00:00:00Z')
        }
      },
      {
        id: 'chunk-2',
        content: 'Beta document on architecture',
        embedding: [0, 1, 0, 0],
        chunkIndex: 0,
        totalChunks: 1,
        metadata: {
          source: 'doc-1',
          sourceType: 'local-file',
          createdAt: new Date('2026-12-02T00:00:00Z')
        }
      }
    ];

    await store.addChunks(chunks);

    // Search closest to [1, 0, 0, 0] with minScore filter
    const results = await store.search([1, 0, 0, 0], { topK: 5, minScore: 0.8 });
    expect(results).toHaveLength(1);
    expect(results[0].chunk.id).toBe('chunk-1');
    expect(results[0].score).toBeGreaterThan(0.95);

    // Filter by sourceType
    const filtered = await store.search([0.5, 0.5, 0, 0], {
      topK: 5,
      filters: { sourceType: ['local-file'] }
    });
    expect(filtered).toHaveLength(1);
    expect(filtered[0].chunk.id).toBe('chunk-2');

    // Stats & delete
    const statsBefore = await store.getStats();
    expect(statsBefore.totalVectors).toBeGreaterThanOrEqual(3); // init + 2 chunks

    await store.deleteChunks(['chunk-1']);
    const afterDelete = await store.search([1, 0, 0, 0], { topK: 5, minScore: 0.8 });
    expect(afterDelete).toHaveLength(0);
  });

  it('retains full recall with metadata filters when >20 non-matching neighbors are closer', async () => {
    const distractors: DocumentChunk[] = Array.from({ length: 24 }, (_, idx) => ({
      id: `distractor-${idx}`,
      content: `Session history chunk ${idx}`,
      embedding: [1, 0, 0, 0],
      chunkIndex: idx,
      totalChunks: 24,
      metadata: {
        source: `session-${idx}`,
        sourceType: 'session-history',
        sessionId: `session-${idx}`,
        createdAt: new Date('2026-12-01T00:00:00Z')
      }
    }));

    const target: DocumentChunk = {
      id: 'target-local-file',
      content: 'Target local file document',
      embedding: [0, 1, 0, 0],
      chunkIndex: 0,
      totalChunks: 1,
      metadata: {
        source: 'notes.md',
        sourceType: 'local-file',
        createdAt: new Date('2026-12-02T00:00:00Z')
      }
    };

    await store.addChunks([...distractors, target]);

    const filtered = await store.search([1, 0, 0, 0], {
      topK: 1,
      filters: { sourceType: ['local-file'] }
    });

    expect(filtered).toHaveLength(1);
    expect(filtered[0].chunk.id).toBe('target-local-file');

    // Non-matching filter returns empty directly via DB-side prefilter
    const empty = await store.search([1, 0, 0, 0], {
      topK: 5,
      filters: { sourceType: ['web-search'] }
    });
    expect(empty).toHaveLength(0);
  });

  it('migrates legacy LanceDB schema on open without losing recall or failing addChunks', async () => {
    const legacyDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yui-lancedb-legacy-'));
    try {
      const { connect } = await import('@lancedb/lancedb');
      const db = await connect(legacyDir);
      const legacyRows = [
        ...Array.from({ length: 230 }, (_, idx) => ({
          id: `legacy-distractor-${idx}`,
          vector: [1, 0, 0, 0],
          text: `Legacy session chunk ${idx}`,
          metadata: JSON.stringify({
            source: `session-${idx}`,
            sourceType: 'session-history',
            sessionId: `session-${idx}`,
            createdAt: '2026-12-01T00:00:00.000Z',
            chunkIndex: idx,
            totalChunks: 230
          })
        })),
        {
          id: 'legacy-target-local',
          vector: [0, 1, 0, 0],
          text: 'Legacy local-file target',
          metadata: JSON.stringify({
            source: 'legacy.md',
            sourceType: 'local-file',
            createdAt: '2026-12-02T00:00:00.000Z',
            chunkIndex: 0,
            totalChunks: 1
          })
        }
      ];
      await db.createTable('yui_knowledge', legacyRows);

      const migratedStore = new VectorStore({
        storePath: legacyDir,
        embeddingDimension: 4,
        embeddingProvider: 'local',
        embeddingModel: 'test-model',
        indexType: 'IVF_FLAT',
        distanceMetric: 'cosine'
      });
      await migratedStore.initialize();

      // Search with filter must find the single target among 230 closer distractors
      const found = await migratedStore.search([1, 0, 0, 0], {
        topK: 1,
        filters: { sourceType: ['local-file'] }
      });
      expect(found).toHaveLength(1);
      expect(found[0].chunk.id).toBe('legacy-target-local');

      // Adding new chunks must succeed on the migrated schema
      await migratedStore.addChunks([
        {
          id: 'post-migration-chunk',
          content: 'Newly added after migration',
          embedding: [0, 0, 1, 0],
          chunkIndex: 0,
          totalChunks: 1,
          metadata: {
            source: 'new.md',
            sourceType: 'local-file',
            createdAt: new Date('2026-12-03T00:00:00Z')
          }
        }
      ]);
      await migratedStore.close();

      // Re-opening must preserve both migrated and newly added chunks
      const reopened = new VectorStore({
        storePath: legacyDir,
        embeddingDimension: 4,
        embeddingProvider: 'local',
        embeddingModel: 'test-model',
        indexType: 'IVF_FLAT',
        distanceMetric: 'cosine'
      });
      await reopened.initialize();
      const allLocal = await reopened.search([0, 0.5, 0.5, 0], {
        topK: 5,
        filters: { sourceType: ['local-file'] }
      });
      const ids = allLocal.map(r => r.chunk.id);
      expect(ids).toContain('legacy-target-local');
      expect(ids).toContain('post-migration-chunk');
      await reopened.close();
    } finally {
      await fs.rm(legacyDir, { recursive: true, force: true });
    }
  });
});
