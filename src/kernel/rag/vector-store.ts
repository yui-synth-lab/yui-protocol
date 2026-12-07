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

      // Create or open table
      try {
        this.table = await this.db.openTable('yui_knowledge');
        console.log('[VectorStore] Opened existing table: yui_knowledge');
        await this.migrateLegacyTableIfNeeded();
      } catch (error) {
        // Table doesn't exist, create it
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
        ]);
      }

      this.initialized = true;
      console.log('[VectorStore] Initialization complete');
    } catch (error) {
      console.error('[VectorStore] Initialization failed:', error);
      throw new Error(`Failed to initialize vector store: ${error}`);
    }
  }

  /**
   * Detect legacy LanceDB tables (id/vector/text/metadata only) and migrate them
   * in-place by backfilling indexed metadata columns from the JSON metadata field.
   */
  private async migrateLegacyTableIfNeeded(): Promise<void> {
    if (!this.db || !this.table) return;

    const schema = await this.table.schema();
    const fieldNames = new Set(schema.fields.map((f: { name: string }) => f.name));
    const requiredColumns = ['sourceType', 'agentId', 'sessionId', 'createdAtMs'];
    const missingColumns = requiredColumns.filter(col => !fieldNames.has(col));
    if (missingColumns.length === 0) {
      return;
    }

    console.log(`[VectorStore] Migrating legacy table schema (adding ${missingColumns.join(', ')})`);
    const existingRows = (await this.table.query().toArray()) as any[];
    const migratedRows = existingRows.map((row: any) => {
      let metadata: Record<string, any> = {};
      try {
        metadata = typeof row.metadata === 'string' ? JSON.parse(row.metadata) : (row.metadata || {});
      } catch {
        metadata = {};
      }
      const createdMs = metadata.createdAt ? new Date(metadata.createdAt).getTime() : 0;
      return {
        id: String(row.id),
        vector: Array.from(row.vector || new Array(this.config.embeddingDimension).fill(0)),
        text: String(row.text ?? ''),
        sourceType: String(metadata.sourceType || 'custom'),
        agentId: String(metadata.agentId || ''),
        sessionId: String(metadata.sessionId || ''),
        createdAtMs: Number.isFinite(createdMs) ? createdMs : 0,
        metadata: typeof row.metadata === 'string' ? row.metadata : JSON.stringify(metadata)
      };
    });

    if (migratedRows.length === 0) {
      migratedRows.push({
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
      });
    }

    this.table = await this.db.createTable('yui_knowledge', migratedRows, { mode: 'overwrite' });
    console.log(`[VectorStore] Migrated ${migratedRows.length} rows to indexed metadata schema`);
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

      const whereClause = this.buildWhereClause(options.filters);
      let rawResults: any[];
      try {
        // Prefer DB-side prefiltering so non-matching rows are never materialized in JS
        const query = this.table
          .vectorSearch(queryVector)
          .distanceType(distanceType);
        if (whereClause) {
          query.where(whereClause);
        }
        rawResults = (await query.limit(topK).toArray()) as any[];
      } catch (prefilterError) {
        // Legacy table fallback (tables created before metadata columns existed)
        console.warn('[VectorStore] DB prefilter unavailable on legacy schema, falling back to bounded JS filter:', prefilterError);
        const totalRows = await this.table.countRows();
        const boundedLimit = hasFilters ? Math.min(Math.max(totalRows, 1), Math.max(topK * 10, 200)) : topK + 1;
        rawResults = (await this.table
          .vectorSearch(queryVector)
          .distanceType(distanceType)
          .limit(boundedLimit)
          .toArray()) as any[];
      }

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
