import type { Role } from '@prisma/client';
import type { Request } from 'express';

export interface AuthUser {
  id: number;
  username: string;
  role: Role;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}
