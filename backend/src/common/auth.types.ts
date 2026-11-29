import { Role } from '@prisma/client';

export interface AuthUser {
  id: string;
  role: Role;
  name: string;
  phone: string;
}

export interface JwtPayload {
  sub: string;
  role: Role;
  tv: number;
}
