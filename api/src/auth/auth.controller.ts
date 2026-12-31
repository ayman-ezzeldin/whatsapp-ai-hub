import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthService } from './auth.service';
import { JwtAuthGuard, type JwtPayload } from './jwt-auth.guard';

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

const CreateAgentSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
});

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Post('login')
  async login(@Body() body: unknown) {
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('أدخل بريد إلكتروني صحيح وكلمة مرور (6 أحرف على الأقل)');
    }
    return this.auth.login(parsed.data.email, parsed.data.password);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  async me(@Req() req: { user: JwtPayload }) {
    return { user: await this.auth.me(req.user.sub) };
  }

  @UseGuards(JwtAuthGuard)
  @Get('staff')
  async listStaff() {
    return { staff: await this.auth.listStaff() };
  }

  @UseGuards(JwtAuthGuard)
  @Post('agents')
  async createAgent(@Req() req: { user: JwtPayload }, @Body() body: unknown) {
    if (req.user.role !== 'admin') {
      throw new ForbiddenException('الأدمن فقط يمكنه إضافة موظفين جدد');
    }
    const parsed = CreateAgentSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('البيانات غير مكتملة أو غير صحيحة');
    }
    return { agent: await this.auth.createAgent(parsed.data.name, parsed.data.email, parsed.data.password) };
  }
}
