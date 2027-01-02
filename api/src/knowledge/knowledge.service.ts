import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { GoogleGenAI } from '@google/genai';
import { DbService } from '../db/db.service';

export type KnowledgeEntry = {
  id: number;
  title: string;
  content: string;
  created_at: string;
};

@Injectable()
export class KnowledgeService {
  private readonly embedModel = 'gemini-embedding-2';

  constructor(@Inject(DbService) private readonly db: DbService) {}

  private getAiClient(): GoogleGenAI | null {
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key || key === 'your_gemini_api_key') return null;
    return new GoogleGenAI({ apiKey: key });
  }

  private toVectorLiteral(vec: number[]): string {
    return `[${vec.join(',')}]`;
  }

  async embedText(text: string): Promise<number[]> {
    const ai = this.getAiClient();
    if (!ai) throw new Error('GEMINI_API_KEY is not configured');
    const res = await ai.models.embedContent({ model: this.embedModel, contents: text });
    const values = res.embeddings?.[0]?.values;
    if (!values || values.length === 0) throw new Error('Empty embedding returned');
    return values;
  }

  async listEntries(): Promise<KnowledgeEntry[]> {
    const res = await this.db.query<KnowledgeEntry>(
      'SELECT id, title, content, created_at FROM knowledge_chunks ORDER BY id DESC;'
    );
    return res.rows;
  }

  async upsertEntry(title: string, content: string): Promise<KnowledgeEntry> {
    const cleanTitle = title.trim();
    const cleanContent = content.trim();
    const vector = await this.embedText(`${cleanTitle}\n${cleanContent}`);

    const res = await this.db.query<KnowledgeEntry>(
      `INSERT INTO knowledge_chunks (title, content, embedding)
       VALUES ($1, $2, $3::vector)
       ON CONFLICT (title) DO UPDATE
         SET content = EXCLUDED.content,
             embedding = EXCLUDED.embedding
       RETURNING id, title, content, created_at;`,
      [cleanTitle, cleanContent, this.toVectorLiteral(vector)]
    );
    return res.rows[0];
  }

  async deleteEntry(id: number) {
    const res = await this.db.query('DELETE FROM knowledge_chunks WHERE id = $1 RETURNING id;', [id]);
    if (res.rowCount === 0) throw new NotFoundException('العنصر غير موجود');
    return { deleted: true, id };
  }

  async search(query: string, limit = 2) {
    const countRes = await this.db.query<{ count: string }>('SELECT COUNT(*) FROM knowledge_chunks;');
    if (Number(countRes.rows[0].count) === 0) {
      return { matches: [], note: 'Knowledge base is empty' };
    }

    const qVec = await this.embedText(query);
    const res = await this.db.query<{ title: string; content: string; score: number }>(
      `SELECT title, content, (1 - (embedding <=> $1::vector)) AS score
       FROM knowledge_chunks
       ORDER BY embedding <=> $1::vector
       LIMIT $2;`,
      [this.toVectorLiteral(qVec), limit]
    );

    return {
      matches: res.rows.map((r) => ({
        title: r.title,
        score: Number(Number(r.score).toFixed(4)),
        content: r.content,
      })),
    };
  }
}
