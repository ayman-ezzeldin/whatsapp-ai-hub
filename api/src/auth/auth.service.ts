import {
  Inject,
  Injectable,
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { DbService } from '../db/db.service';

export type PublicUser = {
  id: number;
  name: string;
  email: string;
  role: 'admin' | 'agent';
  createdAt: string;
};

type DbUserRow = {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  role: 'admin' | 'agent';
  created_at: string;
};

function toPublicUser(row: DbUserRow): PublicUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    createdAt: row.created_at,
  };
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DbService) private readonly db: DbService,
    @Inject(JwtService) private readonly jwt: JwtService
  ) {}

  async login(email: string, password: string) {
    const res = await this.db.query<DbUserRow>(
      'SELECT * FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1;',
      [email.trim()]
    );
    const user = res.rows[0];
    if (!user) throw new UnauthorizedException('بيانات الدخول غير صحيحة');

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) throw new UnauthorizedException('بيانات الدخول غير صحيحة');

    const token = await this.jwt.signAsync({
      sub: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    });

    return { accessToken: token, user: toPublicUser(user) };
  }

  async createAgent(name: string, email: string, password: string) {
    const existing = await this.db.query(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1;',
      [email.trim()]
    );
    if (existing.rows.length > 0) {
      throw new ConflictException('البريد الإلكتروني مستخدم بالفعل');
    }
    const hash = await bcrypt.hash(password, 10);
    const res = await this.db.query<DbUserRow>(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'agent')
       RETURNING *;`,
      [name.trim(), email.trim().toLowerCase(), hash]
    );
    return toPublicUser(res.rows[0]);
  }

  async me(userId: number) {
    const res = await this.db.query<DbUserRow>(
      'SELECT * FROM users WHERE id = $1 LIMIT 1;',
      [userId]
    );
    if (!res.rows[0]) throw new UnauthorizedException('User not found');
    return toPublicUser(res.rows[0]);
  }

  async listStaff() {
    const res = await this.db.query<DbUserRow>(
      'SELECT * FROM users ORDER BY id ASC;'
    );
    return res.rows.map(toPublicUser);
  }
}
