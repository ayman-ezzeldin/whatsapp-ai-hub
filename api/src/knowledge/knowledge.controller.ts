import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { KnowledgeService } from './knowledge.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

const UpsertKnowledgeSchema = z.object({
  title: z.string().min(2),
  content: z.string().min(5),
});

@UseGuards(JwtAuthGuard)
@Controller('knowledge')
export class KnowledgeController {
  constructor(@Inject(KnowledgeService) private readonly knowledge: KnowledgeService) {}

  @Get()
  async list() {
    return { entries: await this.knowledge.listEntries() };
  }

  @Post()
  async upsert(@Body() body: unknown) {
    const parsed = UpsertKnowledgeSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('العنوان والمحتوى مطلوبان');
    }
    const entry = await this.knowledge.upsertEntry(parsed.data.title, parsed.data.content);
    return { entry };
  }

  @Delete(':id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    return this.knowledge.deleteEntry(id);
  }
}
