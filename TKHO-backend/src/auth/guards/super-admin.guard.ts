import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { isSuperAdminAuth } from '../super-admin.util';

/** JWT payload must be SuperAdmin (`isSuperAdmin` or role SuperAdmin). */
@Injectable()
export class SuperAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{
      user?: { isSuperAdmin?: boolean; role?: string };
    }>();
    if (!isSuperAdminAuth(req.user)) {
      throw new ForbiddenException('SuperAdmin access required');
    }
    return true;
  }
}
