import { Controller, Get } from '@nestjs/common';

@Controller()
export class HealthController {
  @Get('health')
  check() {
    return {
      status: 'ok',
      service: 'whatsapp-ai-hub-api',
      step: 1,
      timestamp: new Date().toISOString(),
    };
  }
}
