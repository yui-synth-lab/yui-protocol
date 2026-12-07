import { connect, type Table, type Connection } from '@lancedb/lancedb';
import * as fs from 'fs/promises';
import * as path from 'path';
import {
  VectorEmbedding,
  DocumentChunk,
  VectorStoreConfig,
  RAGQuery,
  RetrievalResult
} from '../../types/rag.js';

/**
 * LanceDB-based vector store for RAG functionality
 */
export class VectorStore {
  private db: Connection | null = null;
  private table: Table | null = null;
  private config: VectorStoreConfig;
  private initialized: boolean = false;

  constructor(config: VectorStoreConfig) {
    this.config = config;
  }

  /**
   * Initialize the vector store
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      console.log('[VectorStore] Already initialized');
      return;
    }

    try {
      // Ensure store directory exists
      await fs.mkdir(this.config.storePath, { recursive: true });

      // Connect to LanceDB
      this.db = await connect(this.config.storePath);
      console.log(`[VectorStore] Connected to LanceDB at ${this.config.storePath}`);

      // Only create if absent. A migration failure must never be mistaken for
      // an absent table, and concurrent creators must not replace existing data.
      if ((await this.db.tableNames()).includes('yui_knowledge')) {
        this.table = await this.db.openTable('yui_knowledge');
        console.log('[VectorStore] Opened existing table: yui_knowledge');
      } else {
        console.log('[VectorStore] Creating new table: yui_knowledge');
        this.table = await this.db.createTable('yui_knowledge', [
          {
            id: 'init',
            vector: new Array(this.config.embeddingDimension).fill(0),
            text: 'Initialization document',
            sourceType: 'custom',
            agentId: '',
            sessionId: '',
            createdAtMs: 0,
            metadata: JSON.stringify({
              source: 'system',
              sourceType: 'custom',
              createdAt: new Date().toISOString()
            })
          }
        ], { mode: 'exist_ok' });
      }

      await this.migrateLegacyTableIfNeeded();

      this.initialized = true;
      console.log('[VectorStore] Initialization complete');
    } catch (error) {
      console.error('[VectorStore] Initialization failed:', error);
      throw new Error(`Failed to initialize vector store: ${error}`);
    }
  }

  /**
   * Add nullable metadata columns transactionally without replacing existing
   * rows. Backfill only those columns; concurrent appends are never discarded.
   */
  private async migrateLegacyTableIfNeeded(): Promise<void> {
    if (!this.table) return;
    const columns = [
      { name: 'sourceType', valueSql: 'CAST(NULL AS STRING)' },
      { name: 'agentId', valueSql: 'CAST(NULL AS STRING)' },
      { name: 'sessionId', valueSql: 'CAST(NULL AS STRING)' },
      { name: 'createdAtMs', valueSql: 'CAST(NULL AS DOUBLE)' }
    ];
    await this.table.checkoutLatest();
    const fields = new Set((await this.table.schema()).fields.map(f => f.name));
    const missing = columns.filter(col => !fields.has(col.name));
    if (missing.length > 0) {
      console.log(`[VectorStore] Adding legacy metadata columns: ${missing.map(c => c.name).join(', ')}`);
      try {
        await this.table.addColumns(missing);
      } catch (error) {
        // A concurrent initializer may have added them. Only suppress that
        // specific resolved state; otherwise fail without replacing anything.
        await this.table.checkoutLatest();
        const current = new Set((await this.table.schema()).fields.map(f => f.name));
        if (columns.some(c => !current.has(c.name))) throw error;
      }
    }
    await this.backfillPendingMetadata();
  }

  /** Resume interrupted migrations and handle rows appended by legacy writers. */
  private async backfillPendingMetadata(): Promise<void> {
    if (!this.table) return;
    const table = this.table;
    const pending = '"sourceType" IS NULL OR "agentId" IS NULL OR "sessionId" IS NULL OR "createdAtMs" IS NULL';
    await table.checkoutLatest();
    for (;;) {
      // Only transfer the columns needed for backfill, in bounded batches.
      const rows = await table.query().where(pending).select(['id', 'metadata']).limit(256).toArray();
      if (rows.length === 0) return;
      const unique = new Map<string, { id: string; metadata: string; sourceType: string; agentId: string; sessionId: string; createdAtMs: number }>();
      for (const row of rows) {
        if (typeof row.id !== 'string' || typeof row.metadata !== 'string') {
          throw new Error('Invalid legacy RAG row identity or metadata');
        }
        const metadata = JSON.parse(row.metadata);
        if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
          throw new Error(`Invalid legacy RAG metadata for ${row.id}`);
        }
        const createdMs = metadata.createdAt ? new Date(metadata.createdAt).getTime() : 0;
        unique.set(JSON.stringify([row.id, row.metadata]), {
          id: row.id,
          metadata: row.metadata,
          sourceType: String(metadata.sourceType || 'custom'),
          agentId: String(metadata.agentId || ''),
          sessionId: String(metadata.sessionId || ''),
          createdAtMs: Number.isFinite(createdMs) ? createdMs : 0
        });
      }
      // Match identity AND the exact original metadata, and update only the
      // supplied columns. No insert/delete clause: concurrent changes survive.
      const result = await table.mergeInsert(['id', 'metadata'])
        .whenMatchedUpdateAll()
        .execute([...unique.values()]);
      await table.checkoutLatest();
      if (result.numUpdatedRows === 0) {
        // A concurrent deletion or edit can invalidate the entire batch.
        // Fail explicitly instead of looping forever or losing data.
        if (await table.countRows(pending) > 0) {
          throw new Error('Concurrent legacy metadata updates prevented backfill; retry the operation');
        }
        return;
      }
    }
  }

  /**
   * Add document chunks to the vector store
   */
  async addChunks(chunks: DocumentChunk[]): Promise<void> {
    if (!this.initialized || !this.table) {
      throw new Error('Vector store not initialized');
    }

    if (chunks.length === 0) {
      console.log('[VectorStore] No chunks to add');
      return;
    }

    try {
      const records = chunks.map(chunk => ({
        id: chunk.id,
        vector: chunk.embedding || new Array(this.config.embeddingDimension).fill(0),
        text: chunk.content,
        sourceType: chunk.metadata.sourceType || 'custom',
        agentId: chunk.metadata.agentId || '',
        sessionId: chunk.metadata.sessionId || '',
        createdAtMs: chunk.metadata.createdAt.getTime(),
        metadata: JSON.stringify({
          ...chunk.metadata,
          chunkIndex: chunk.chunkIndex,
          totalChunks: chunk.totalChunks,
          createdAt: chunk.metadata.createdAt.toISOString(),
          updatedAt: chunk.metadata.updatedAt?.toISOString()
        })
      }));

      await this.table.add(records);
      console.log(`[VectorStore] Added ${chunks.length} chunks to vector store`);
    } catch (error) {
      console.error('[VectorStore] Failed to add chunks:', error);
      throw new Error(`Failed to add chunks: ${error}`);
    }
  }

  /**
   * Build SQL WHERE clause for DB-side prefiltering on indexed metadata columns
   */
  private buildWhereClause(filters?: RAGQuery['filters']): string | undefined {
    const clauses: string[] = ["id != 'init'"];
    const esc = (val: string) => val.replace(/'/g, "''");

    if (filters?.sourceType && filters.sourceType.length > 0) {
      const list = filters.sourceType.map(s => `'${esc(s)}'`).join(', ');
      clauses.push(`"sourceType" IN (${list})`);
    }
    if (filters?.agentId) {
      clauses.push(`"agentId" = '${esc(filters.agentId)}'`);
    }
    if (filters?.sessionId) {
      clauses.push(`"sessionId" = '${esc(filters.sessionId)}'`);
    }
    if (filters?.dateRange) {
      clauses.push(
        `"createdAtMs" >= ${filters.dateRange.start.getTime()} AND "createdAtMs" <= ${filters.dateRange.end.getTime()}`
      );
    }

    return clauses.join(' AND ');
  }

  /**
   * Search for similar documents
   */
  async search(queryVector: number[], options: {
    topK?: number;
    minScore?: number;
    filters?: RAGQuery['filters'];
  } = {}): Promise<RetrievalResult[]> {
    if (!this.initialized || !this.table) {
      throw new Error('Vector store not initialized');
    }

    try {
      const topK = options.topK || 5;
      const hasFilters = Boolean(
        options.filters && (
          (options.filters.sourceType && options.filters.sourceType.length > 0) ||
          options.filters.agentId ||
          options.filters.sessionId ||
          options.filters.dateRange
        )
      );
      const distanceType: 'cosine' | 'dot' | 'l2' = this.config.distanceMetric === 'euclidean'
        ? 'l2'
        : (this.config.distanceMetric ?? 'cosine');

      const filterRows = (rawResults: any[]): RetrievalResult[] => {
        const matched: RetrievalResult[] = [];
        for (const result of rawResults) {
          if (result.id === 'init') continue;

          const metadata = typeof result.metadata === 'string'
            ? JSON.parse(result.metadata)
            : (result.metadata || {});

          if (options.filters) {
            if (
              options.filters.sourceType &&
              options.filters.sourceType.length > 0 &&
              !options.filters.sourceType.includes(metadata.sourceType)
            ) {
              continue;
            }
            if (options.filters.agentId && metadata.agentId !== options.filters.agentId) {
              continue;
            }
            if (options.filters.sessionId && metadata.sessionId !== options.filters.sessionId) {
              continue;
            }
            if (options.filters.dateRange) {
              const created = new Date(metadata.createdAt).getTime();
              if (
                created < options.filters.dateRange.start.getTime() ||
                created > options.filters.dateRange.end.getTime()
              ) {
                continue;
              }
            }
          }

          const score = this.convertDistanceToScore(Number(result._distance ?? 0));
          if (options.minScore !== undefined && score < options.minScore) {
            continue;
          }

          matched.push({
            chunk: {
              id: result.id,
              content: result.text,
              metadata: {
                ...metadata,
                createdAt: new Date(metadata.createdAt),
                updatedAt: metadata.updatedAt ? new Date(metadata.updatedAt) : undefined
              },
              chunkIndex: metadata.chunkIndex,
              totalChunks: metadata.totalChunks,
              embedding: result.vector ? Array.from(result.vector) : undefined
            },
            score,
            relevance: score
          });

          if (matched.length >= topK) {
            break;
          }
        }
        return matched;
      };

      // A legacy writer may have appended rows since initialization. Resume
      // any pending metadata before filtering, retaining full recall.
      if (hasFilters) await this.backfillPendingMetadata();
      const whereClause = this.buildWhereClause(options.filters);
      const query = this.table.vectorSearch(queryVector).distanceType(distanceType);
      if (whereClause) query.where(whereClause);
      // Errors are explicit rather than silently limiting a legacy search window.
      const rawResults = await query.limit(topK).toArray();

      const retrievalResults = filterRows(rawResults);

      console.log(`[VectorStore] Found ${retrievalResults.length} results for query`);
      return retrievalResults;
    } catch (error) {
      console.error('[VectorStore] Search failed:', error);
      throw new Error(`Search failed: ${error}`);
    }
  }

  /**
   * Delete chunks by ID
   */
  async deleteChunks(chunkIds: string[]): Promise<void> {
    if (!this.initialized || !this.table) {
      throw new Error('Vector store not initialized');
    }

    if (chunkIds.length === 0) {
      return;
    }

    try {
      const deleteCondition = chunkIds
        .map(id => `id = '${id.replace(/'/g, "''")}'`)
        .join(' OR ');
      await this.table.delete(deleteCondition);
      console.log(`[VectorStore] Deleted ${chunkIds.length} chunks`);
    } catch (error) {
      console.error('[VectorStore] Failed to delete chunks:', error);
      throw new Error(`Failed to delete chunks: ${error}`);
    }
  }

  /**
   * Get statistics about the vector store
   */
  async getStats(): Promise<{
    totalVectors: number;
    storeSizeBytes: number;
  }> {
    if (!this.initialized || !this.table) {
      throw new Error('Vector store not initialized');
    }

    try {
      const count = await this.table.countRows();

      // Get directory size
      let storeSizeBytes = 0;
      try {
        const files = await fs.readdir(this.config.storePath);
        for (const file of files) {
          const filePath = path.join(this.config.storePath, file);
          const stats = await fs.stat(filePath);
          if (stats.isFile()) {
            storeSizeBytes += stats.size;
          }
        }
      } catch (error) {
        console.warn('[VectorStore] Failed to calculate store size:', error);
      }

      return {
        totalVectors: count,
        storeSizeBytes
      };
    } catch (error) {
      console.error('[VectorStore] Failed to get stats:', error);
      throw new Error(`Failed to get stats: ${error}`);
    }
  }

  /**
   * Convert distance metric to similarity score (0-1)
   */
  private convertDistanceToScore(distance: number): number {
    // For cosine distance: score = 1 - distance
    // Ensure score is between 0 and 1
    const score = Math.max(0, Math.min(1, 1 - distance));
    return score;
  }

  /**
   * Close the vector store connection
   */
  async close(): Promise<void> {
    if (this.db) {
      // LanceDB connections are automatically managed
      this.db = null;
      this.table = null;
      this.initialized = false;
      console.log('[VectorStore] Connection closed');
    }
  }
}
