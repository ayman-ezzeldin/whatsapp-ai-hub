import { Inject, Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';

@Injectable()
export class AnalyticsService {
  constructor(@Inject(DbService) private readonly db: DbService) {}

  async getSummary() {
    const [convStats, msgStats, kbStats, aiStats, todayStats, monthStats, recentLogs] =
      await Promise.all([
      this.db.query<{
        total: string;
        whatsapp: string;
        web: string;
        ai_active: string;
        human_handoff: string;
      }>(`
        SELECT
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE channel = 'whatsapp') AS whatsapp,
          COUNT(*) FILTER (WHERE channel = 'web') AS web,
          COUNT(*) FILTER (WHERE mode = 'AI_ACTIVE') AS ai_active,
          COUNT(*) FILTER (WHERE mode = 'HUMAN_HANDOFF') AS human_handoff
        FROM conversations;
      `),
      this.db.query<{
        total: string;
        customer: string;
        ai: string;
        agent: string;
        audio: string;
      }>(`
        SELECT
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE sender = 'customer') AS customer,
          COUNT(*) FILTER (WHERE sender = 'ai') AS ai,
          COUNT(*) FILTER (WHERE sender = 'agent') AS agent,
          COUNT(*) FILTER (WHERE media_type = 'audio') AS audio
        FROM messages;
      `),
      this.db.query<{ count: string }>('SELECT COUNT(*) AS count FROM knowledge_chunks;'),
      this.db.query<{
        calls: string;
        prompt_tokens: string;
        completion_tokens: string;
        avg_latency_ms: string;
      }>(`
        SELECT
          COUNT(*) AS calls,
          COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
          COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
          COALESCE(ROUND(AVG(latency_ms)), 0) AS avg_latency_ms
        FROM ai_usage_logs;
      `),
      this.db.query<{
        calls: string;
        prompt_tokens: string;
        completion_tokens: string;
      }>(`
        SELECT
          COUNT(*) AS calls,
          COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
          COALESCE(SUM(completion_tokens), 0) AS completion_tokens
        FROM ai_usage_logs
        WHERE created_at >= CURRENT_DATE;
      `),
      this.db.query<{
        calls: string;
        prompt_tokens: string;
        completion_tokens: string;
      }>(`
        SELECT
          COUNT(*) AS calls,
          COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
          COALESCE(SUM(completion_tokens), 0) AS completion_tokens
        FROM ai_usage_logs
        WHERE created_at >= date_trunc('month', NOW());
      `),
      this.db.query<{
        id: number;
        provider: string;
        model: string;
        prompt_tokens: number;
        completion_tokens: number;
        latency_ms: number;
        created_at: string;
      }>(`
        SELECT id, provider, model, prompt_tokens, completion_tokens, latency_ms, created_at
        FROM ai_usage_logs
        ORDER BY id DESC
        LIMIT 15;
      `),
    ]);

    const promptTokens = Number(aiStats.rows[0].prompt_tokens);
    const completionTokens = Number(aiStats.rows[0].completion_tokens);
    // تقدير تقريبي للتكلفة لو نقلت لخطة مدفوعة (~$0.10 / 1M input, ~$0.40 / 1M output لـ Flash Lite)
    const calcCost = (p: number, c: number) =>
      Number(((p / 1_000_000) * 0.1 + (c / 1_000_000) * 0.4).toFixed(6));

    const todayCalls = Number(todayStats.rows[0].calls);
    const todayPrompt = Number(todayStats.rows[0].prompt_tokens);
    const todayCompletion = Number(todayStats.rows[0].completion_tokens);

    const monthCalls = Number(monthStats.rows[0].calls);
    const monthPrompt = Number(monthStats.rows[0].prompt_tokens);
    const monthCompletion = Number(monthStats.rows[0].completion_tokens);
    const monthEstimatedCostUsd = calcCost(monthPrompt, monthCompletion);

    const billingMode = (process.env.AI_BILLING_MODE ?? 'free').toLowerCase() === 'paid' ? 'paid' : 'free';
    const dailyCallLimit = Math.max(1, Number(process.env.AI_DAILY_LIMIT ?? 500));
    const monthlyCallLimit = Math.max(1, Number(process.env.AI_MONTHLY_CALL_LIMIT ?? 15000));
    const monthlyBudgetUsd = Math.max(0.01, Number(process.env.AI_MONTHLY_BUDGET_USD ?? 10));

    return {
      conversations: {
        total: Number(convStats.rows[0].total),
        whatsapp: Number(convStats.rows[0].whatsapp),
        web: Number(convStats.rows[0].web),
        aiActive: Number(convStats.rows[0].ai_active),
        humanHandoff: Number(convStats.rows[0].human_handoff),
      },
      messages: {
        total: Number(msgStats.rows[0].total),
        customer: Number(msgStats.rows[0].customer),
        ai: Number(msgStats.rows[0].ai),
        agent: Number(msgStats.rows[0].agent),
        audio: Number(msgStats.rows[0].audio),
      },
      knowledgeArticles: Number(kbStats.rows[0].count),
      aiUsage: {
        calls: Number(aiStats.rows[0].calls),
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
        avgLatencyMs: Number(aiStats.rows[0].avg_latency_ms),
        estimatedPaidCostUsd: calcCost(promptTokens, completionTokens),
      },
      quota: {
        billingMode,
        today: {
          calls: todayCalls,
          limit: dailyCallLimit,
          remaining: Math.max(0, dailyCallLimit - todayCalls),
          percent: Math.min(100, Number(((todayCalls / dailyCallLimit) * 100).toFixed(1))),
          tokens: todayPrompt + todayCompletion,
        },
        month: {
          calls: monthCalls,
          limit: monthlyCallLimit,
          remaining: Math.max(0, monthlyCallLimit - monthCalls),
          percent: Math.min(100, Number(((monthCalls / monthlyCallLimit) * 100).toFixed(1))),
          tokens: monthPrompt + monthCompletion,
          estimatedCostUsd: monthEstimatedCostUsd,
          budgetUsd: monthlyBudgetUsd,
          remainingBudgetUsd: Math.max(0, Number((monthlyBudgetUsd - monthEstimatedCostUsd).toFixed(6))),
          budgetPercent: Math.min(100, Number(((monthEstimatedCostUsd / monthlyBudgetUsd) * 100).toFixed(2))),
        },
      },
      recentLogs: recentLogs.rows,
    };
  }
}
