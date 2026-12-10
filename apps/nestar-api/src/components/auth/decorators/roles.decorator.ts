import { SetMetadata } from '@nestjs/common';
import type { MemberType } from '../../../libs/enums/member.enum';

export const MEMBER_ROLES_KEY = 'roles';

export const Roles = (...roles: MemberType[]) => SetMetadata(MEMBER_ROLES_KEY, roles);
