import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Pool, type QueryResult, type QueryResultRow } from 'pg';
import * as bcrypt from 'bcryptjs';

@Injectable()
export class DbService implements OnModuleInit, OnModuleDestroy {
  public readonly pool: Pool;

  constructor() {
    const connectionString =
      process.env.DATABASE_URL ??
      'postgres://hub:hub_password@localhost:5433/whatsapp_ai_hub';
    this.pool = new Pool({ connectionString });
  }

  async query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[]
  ): Promise<QueryResult<T>> {
    return this.pool.query<T>(text, params);
  }

  async onModuleInit() {
    await this.initSchema();
    await this.seedDefaultAdmin();
  }

  async onModuleDestroy() {
    await this.pool.end();
  }

  private async initSchema() {
    await this.pool.query(`CREATE EXTENSION IF NOT EXISTS vector;`);
    await this.pool.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;`);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'agent' CHECK (role IN ('admin', 'agent')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS conversations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'web', 'telegram')),
        external_id TEXT NOT NULL,
        customer_name TEXT NOT NULL DEFAULT 'عميل جديد',
        mode TEXT NOT NULL DEFAULT 'AI_ACTIVE' CHECK (mode IN ('AI_ACTIVE', 'HUMAN_HANDOFF')),
        assigned_agent_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        unread_count INTEGER NOT NULL DEFAULT 0,
        last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (channel, external_id)
      );
    `);

    // ترقية آمنة لقاعدة البيانات الحالية لدعم قناة telegram
    await this.pool.query(`
      ALTER TABLE conversations DROP CONSTRAINT IF EXISTS conversations_channel_check;
      ALTER TABLE conversations ADD CONSTRAINT conversations_channel_check
        CHECK (channel IN ('whatsapp', 'web', 'telegram'));
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS messages (
        id SERIAL PRIMARY KEY,
        conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        sender TEXT NOT NULL CHECK (sender IN ('customer', 'ai', 'agent', 'system')),
        body TEXT NOT NULL,
        media_type TEXT NOT NULL DEFAULT 'text',
        external_message_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_messages_conversation
      ON messages (conversation_id, id);
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS knowledge_chunks (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL UNIQUE,
        content TEXT NOT NULL,
        embedding vector(3072) NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS ai_usage_logs (
        id SERIAL PRIMARY KEY,
        conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        prompt_tokens INTEGER NOT NULL DEFAULT 0,
        completion_tokens INTEGER NOT NULL DEFAULT 0,
        latency_ms INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
        product_name TEXT NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1,
        customer_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        address TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'cancelled')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    console.log('[DB] Schema verified (users, conversations, messages, knowledge_chunks, ai_usage_logs, orders).');
  }

  private async seedDefaultAdmin() {
    const res = await this.pool.query<{ count: string }>('SELECT COUNT(*) FROM users;');
    if (Number(res.rows[0].count) === 0) {
      const hash = await bcrypt.hash('Admin@123', 10);
      await this.pool.query(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, 'admin');`,
        ['Ayman Ezzeldin', 'admin@hub.local', hash]
      );
      console.log('[DB] Seeded default admin -> admin@hub.local / Admin@123');
    }
  }
}
