import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { ApprovePendingDto } from './dto/approve-pending.dto';
import { CreateSuperAdminDto } from './dto/create-super-admin.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateSuperAdminDto } from './dto/update-super-admin.dto';
import {
  ListPendingUsersQuery,
  ListUsersQuery,
} from './dto/list-users-query.dto';
import { SubmitPendingUserDto } from './dto/submit-pending-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { isSuperAdminAuth, isSuperAdminRole } from '../auth/super-admin.util';
import {
  formatUserDisplayName,
  userDisplayNameSelect,
} from '../common/user-display-name';
import { getAppCalendarYear } from '../common/app-timezone';
import {
  batchCountUsedForYear,
  batchLoadYearlyOverrides,
  countEvUsedForYear,
  countVenueUsedForYear,
  yearDateBounds,
} from '../common/user-quota';
import { UpsertYearlyQuotaDto } from './dto/upsert-yearly-quota.dto';
import { SystemSettingsService } from '../system-settings/system-settings.service';
import {
  corpUserIdRuleMessage,
  isValidCorpUserId,
  sanitizeCorpUserId,
} from '../common/corp-user-id-rule';

const MAX_PAGE_SIZE = 100;
const MAX_EXPORT_SIZE = 5000;

const userSelect = {
  id: true,
  corpId: true,
  firstName: true,
  lastName: true,
  employeeNo: true,
  rank: true,
  departmentId: true,
  accessRoleId: true,
  email: true,
  contact: true,
  annualQuotaEv: true,
  usedQuotaEv: true,
  annualQuotaVenue: true,
  usedQuotaVenue: true,
  status: true,
  lastLoginTime: true,
  inactiveTime: true,
  inactivedBy: true,
  createdAt: true,
  department: { select: { department_name: true } },
  access_roles: { select: { role_name: true } },
} satisfies Prisma.UserSelect;

@Injectable()
export class UserManagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly systemSettings: SystemSettingsService,
  ) {}

  /** Sanitize + validate CORP User ID against Administrator rule / length. */
  private async normalizeCorpId(raw: unknown): Promise<string> {
    const policy = await this.systemSettings.getCorpUserIdPolicy();
    const lengths = {
      minLength: policy.minLength,
      maxLength: policy.maxLength,
    };
    const corpId = sanitizeCorpUserId(raw, policy.rule, lengths);
    if (!isValidCorpUserId(corpId, policy.rule, lengths)) {
      throw new BadRequestException(
        corpUserIdRuleMessage(policy.rule, lengths),
      );
    }
    return corpId;
  }

  /** Count Active users that consume the capacity limit (excludes system-hidden accounts). */
  private async countActiveUsersForCapacity(): Promise<number> {
    return this.prisma.user.count({
      where: {
        AND: [
          { isSystemHidden: false },
          { status: { equals: 'Active', mode: 'insensitive' } },
          this.hideSuperAdminWhere(),
        ],
      },
    });
  }

  /** Admin User Management capacity summary. */
  async getActiveUserCapacity() {
    const [maxActiveUsers, activeUsers] = await Promise.all([
      this.systemSettings.getMaxActiveUsers(),
      this.countActiveUsersForCapacity(),
    ]);
    return { maxActiveUsers, activeUsers };
  }

  /**
   * Block creating/activating another Active user when at capacity.
   * Message surfaces on Add / Approve / Activate.
   */
  private async assertActiveUserCapacityAvailable(options?: {
    roleName?: string | null;
  }): Promise<void> {
    if (isSuperAdminRole(options?.roleName)) return;
    const max = await this.systemSettings.getMaxActiveUsers();
    const activeCount = await this.countActiveUsersForCapacity();
    if (activeCount >= max) {
      throw new BadRequestException(
        `Active user limit reached (${max}). Cannot add or activate more users.`,
      );
    }
  }

  private async assertTargetUserVisibleToActor(
    id: bigint,
    _auth: { isSuperAdmin?: boolean; role?: string } | null | undefined,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, access_roles: { select: { role_name: true } } },
    });
    if (!user) throw new NotFoundException('User not found');
    // SuperAdmin accounts are not managed via general User Management APIs
    if (isSuperAdminRole(user.access_roles?.role_name ?? '')) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  private assertCanAssignRole(
    roleName: string | undefined,
    auth: { isSuperAdmin?: boolean; role?: string } | null | undefined,
  ) {
    if (isSuperAdminAuth(auth)) return;
    if (isSuperAdminRole(roleName)) {
      throw new ForbiddenException('Operation not allowed');
    }
  }

  private parseApproverId(authSub: any): bigint {
    const raw = String(authSub ?? '').trim();
    if (!/^\d+$/.test(raw)) {
      throw new BadRequestException('Invalid approver user id');
    }
    return BigInt(raw);
  }

  private statusToDb(s: string | undefined): string {
    const x = String(s ?? '')
      .trim()
      .toLowerCase();
    if (x === 'inactive') return 'Inactive';
    if (x === 'expired') return 'Expired';
    return 'Active';
  }

  private statusFromDb(s: string | undefined): string {
    const x = String(s ?? '')
      .trim()
      .toLowerCase();
    if (x === 'inactive') return 'inactive';
    if (x === 'expired') return 'expired';
    return 'active';
  }

  /** Set inactiveTime / inactivedBy when status becomes Inactive; clear when reactivated to Active. */
  private inactiveFieldsForStatus(
    statusFe: string,
    inactivedBy?: string | null,
  ): { inactiveTime?: Date | null; inactivedBy?: string | null } {
    const db = this.statusToDb(statusFe);
    if (db === 'Inactive') {
      return {
        inactiveTime: new Date(),
        ...(inactivedBy !== undefined ? { inactivedBy } : {}),
      };
    }
    if (db === 'Active') {
      return { inactiveTime: null, inactivedBy: null };
    }
    return {};
  }

  private async resolveActorDisplayName(
    auth?: { sub?: unknown } | null,
  ): Promise<string> {
    const raw = String(auth?.sub ?? '').trim();
    if (!/^\d+$/.test(raw)) return 'Admin';
    const actor = await this.prisma.user.findUnique({
      where: { id: BigInt(raw) },
      select: userDisplayNameSelect,
    });
    return formatUserDisplayName(actor) || 'Admin';
  }

  private mapUser(
    user: Prisma.UserGetPayload<{ select: typeof userSelect }>,
    quota?: {
      year?: number;
      usedQuotaEv?: number;
      usedQuotaVenue?: number;
      annualQuotaEv?: number | null;
      annualQuotaVenue?: number | null;
      defaultAnnualQuotaEv?: number | null;
      defaultAnnualQuotaVenue?: number | null;
      nextQuotaYear?: number;
      usedQuotaVenueNext?: number;
      annualQuotaVenueNext?: number | null;
    },
  ) {
    const year = quota?.year ?? getAppCalendarYear();
    const nextYear = quota?.nextQuotaYear ?? year + 1;
    return {
      id: user.id.toString(),
      corpId: user.corpId,
      firstName: user.firstName ?? '',
      lastName: user.lastName ?? '',
      name: formatUserDisplayName(user),
      employeeNo: user.employeeNo ?? '',
      rank: user.rank ?? '',
      departmentId: user.departmentId != null ? user.departmentId.toString() : null,
      accessRoleId: user.accessRoleId != null ? user.accessRoleId.toString() : null,
      department: user.department?.department_name ?? null,
      role: user.access_roles?.role_name ?? null,
      email: user.email,
      contact: user.contact,
      quotaYear: year,
      nextQuotaYear: nextYear,
      /** 列表/详情展示：所选年（默认当前自然年）的有效上限 */
      annualQuotaEv: quota?.annualQuotaEv ?? user.annualQuotaEv,
      usedQuotaEv: quota?.usedQuotaEv ?? 0,
      annualQuotaVenue: quota?.annualQuotaVenue ?? user.annualQuotaVenue,
      usedQuotaVenue: quota?.usedQuotaVenue ?? 0,
      /** 下一自然年 Venue 额度（列表第三列） */
      annualQuotaVenueNext:
        quota?.annualQuotaVenueNext ?? user.annualQuotaVenue,
      usedQuotaVenueNext: quota?.usedQuotaVenueNext ?? 0,
      /** 用户默认年额度（无按年覆盖时的回退值） */
      defaultAnnualQuotaEv: quota?.defaultAnnualQuotaEv ?? user.annualQuotaEv,
      defaultAnnualQuotaVenue:
        quota?.defaultAnnualQuotaVenue ?? user.annualQuotaVenue,
      status: this.statusFromDb(user.status),
      lastLoginTime: user.lastLoginTime,
      inactiveTime: user.inactiveTime,
      inactivedBy: user.inactivedBy ?? '',
      createdAt: user.createdAt,
    };
  }

  private async attachCurrentYearQuota(
    rows: Prisma.UserGetPayload<{ select: typeof userSelect }>[],
  ) {
    const year = getAppCalendarYear();
    const nextYear = year + 1;
    const ids = rows.map((r) => r.id);
    const [
      { evUsedByUserId, venueUsedByUserId },
      overrides,
      nextYearUsed,
      nextOverrides,
    ] = await Promise.all([
      batchCountUsedForYear(this.prisma, ids, year),
      batchLoadYearlyOverrides(this.prisma, ids, year),
      batchCountUsedForYear(this.prisma, ids, nextYear),
      batchLoadYearlyOverrides(this.prisma, ids, nextYear),
    ]);

    return rows.map((user) => {
      const id = user.id.toString();
      const override = overrides.get(id);
      const nextOverride = nextOverrides.get(id);
      return this.mapUser(user, {
        year,
        nextQuotaYear: nextYear,
        usedQuotaEv: evUsedByUserId.get(id) ?? 0,
        usedQuotaVenue: venueUsedByUserId.get(id) ?? 0,
        annualQuotaEv:
          override?.annualQuotaEv !== undefined && override?.annualQuotaEv !== null
            ? override.annualQuotaEv
            : user.annualQuotaEv,
        annualQuotaVenue:
          override?.annualQuotaVenue !== undefined &&
          override?.annualQuotaVenue !== null
            ? override.annualQuotaVenue
            : user.annualQuotaVenue,
        usedQuotaVenueNext: nextYearUsed.venueUsedByUserId.get(id) ?? 0,
        annualQuotaVenueNext:
          nextOverride?.annualQuotaVenue !== undefined &&
          nextOverride?.annualQuotaVenue !== null
            ? nextOverride.annualQuotaVenue
            : user.annualQuotaVenue,
        defaultAnnualQuotaEv: user.annualQuotaEv,
        defaultAnnualQuotaVenue: user.annualQuotaVenue,
      });
    });
  }

  private mapPendingUser(p: {
    id: bigint;
    corp_id: string;
    first_name: string;
    last_name: string;
    employee_no: string | null;
    rank: string | null;
    department_id: bigint | null;
    approver_user_id: bigint | null;
    approver_name: string | null;
    email: string | null;
    contact_no: string | null;
    reason: string | null;
    car_plate_no: string | null;
    reject_reason: string | null;
    submitted_at: Date | null;
    handled_at: Date | null;
    approval_status: string;
    departments?: { department_name: string } | null;
  }) {
    const firstName = p.first_name ?? '';
    const lastName = p.last_name ?? '';
    return {
      id: p.id.toString(),
      corpId: p.corp_id,
      firstName,
      lastName,
      name: formatUserDisplayName({ firstName, lastName }),
      employeeNo: p.employee_no ?? '',
      rank: p.rank ?? '',
      department: p.departments?.department_name ?? null,
      departmentId: p.department_id != null ? p.department_id.toString() : null,
      approverUserId: p.approver_user_id != null ? p.approver_user_id.toString() : null,
      approverName: p.approver_name ?? null,
      email: p.email,
      contactNo: p.contact_no,
      reason: p.reason,
      carPlateNo: p.car_plate_no ?? '',
      rejectReason: p.reject_reason,
      submittedAt: p.submitted_at,
      handledAt: p.handled_at,
      approvalStatus: String(p.approval_status || '').toLowerCase(),
    };
  }

  private async nextDepartmentId(): Promise<bigint> {
    const max = await this.prisma.departments.aggregate({ _max: { id: true } });
    return (max._max.id ?? BigInt(0)) + BigInt(1);
  }

  private async resolveDepartmentId(name: string | undefined): Promise<bigint | null> {
    const trimmed = name?.trim();
    if (!trimmed) return null;
    const existing = await this.prisma.departments.findFirst({
      where: { department_name: trimmed },
    });
    if (existing) return existing.id;

    const nextId = await this.nextDepartmentId();
    try {
      const created = await this.prisma.departments.create({
        data: {
          id: nextId,
          department_name: trimmed,
        },
      });
      return created.id;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const row = await this.prisma.departments.findFirst({
          where: { department_name: trimmed },
        });
        if (row) return row.id;
      }
      throw e;
    }
  }

  private async resolveAccessRoleId(roleName: string | undefined): Promise<bigint | null> {
    const trimmed = roleName?.trim();
    if (!trimmed) return null;
    if (isSuperAdminRole(trimmed)) {
      throw new BadRequestException('Invalid role');
    }
    const row = await this.prisma.access_roles.findFirst({
      where: { role_name: trimmed },
    });
    if (!row) throw new BadRequestException('Invalid role');
    return row.id;
  }

  private async nextUserId(): Promise<bigint> {
    const max = await this.prisma.user.aggregate({ _max: { id: true } });
    return (max._max.id ?? BigInt(0)) + BigInt(1);
  }

  private normalizeCarPlateNo(raw: string | null | undefined): string {
    return String(raw ?? '')
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 8)
      .toUpperCase();
  }

  private isEvBookingReason(reason: string | null | undefined): boolean {
    return String(reason ?? '').trim().toLowerCase() === 'ev booking';
  }

  private async nextLicensePlateId(
    tx: Prisma.TransactionClient,
  ): Promise<bigint> {
    const latest = await tx.license_plates.findFirst({
      orderBy: { id: 'desc' },
      select: { id: true },
    });
    return latest ? latest.id + BigInt(1) : BigInt(1);
  }

  private async createLinkedLicensePlate(
    tx: Prisma.TransactionClient,
    userId: bigint,
    plateNumber: string,
  ) {
    const existing = await tx.license_plates.findFirst({
      where: { plate_number: plateNumber },
    });
    if (existing) {
      if (existing.user_id != null && existing.user_id !== userId) {
        throw new ConflictException(
          `License plate ${plateNumber} is already assigned to another user`,
        );
      }
      await tx.license_plates.update({
        where: { id: existing.id },
        data: {
          user_id: userId,
          status: 'active',
          is_default: true,
        },
      });
      return;
    }

    await tx.license_plates.create({
      data: {
        id: await this.nextLicensePlateId(tx),
        user_id: userId,
        plate_number: plateNumber,
        status: 'active',
        is_default: true,
      },
    });
  }

  private async nextPendingUserId(): Promise<bigint> {
    const max = await this.prisma.pending_users.aggregate({ _max: { id: true } });
    return (max._max.id ?? BigInt(0)) + BigInt(1);
  }

  async getRegistrationOptions() {
    const departments = await this.prisma.departments.findMany({
      orderBy: { id: 'asc' },
      select: { id: true, department_name: true },
    });
    return {
      departments: departments.map((d) => ({
        id: d.id.toString(),
        departmentName: d.department_name,
      })),
    };
  }

  async submitPendingUser(dto: SubmitPendingUserDto) {
    const corpId = await this.normalizeCorpId(dto.corpId);
    const firstName = String(dto.firstName ?? '').trim();
    const lastName = dto.lastName.trim();
    const employeeNo = dto.employeeNo?.trim() || null;
    const rank = dto.rank?.trim() || null;
    const email = dto.email.trim();
    const contactNo = dto.contactNo.trim();
    const reason = dto.reason?.trim() || null;
    const carPlateNo = dto.carPlateNo?.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase() || null;
    const departmentId = await this.resolveDepartmentId(dto.department);

    const [existingUser, existingPending] = await Promise.all([
      this.prisma.user.findFirst({
        where: { corpId },
        select: { id: true },
      }),
      this.prisma.pending_users.findFirst({
        where: { corp_id: corpId, approval_status: 'Pending' },
        select: { id: true },
      }),
    ]);
    if (existingUser || existingPending) {
      throw new ConflictException('This CORP User ID has already submitted or owns an account');
    }

    const id = await this.nextPendingUserId();
    const created = await this.prisma.pending_users.create({
      data: {
        id,
        corp_id: corpId,
        first_name: firstName,
        last_name: lastName,
        employee_no: employeeNo,
        rank,
        department_id: departmentId,
        email,
        contact_no: contactNo,
        reason,
        car_plate_no: carPlateNo,
        submitted_at: new Date(),
        approval_status: 'Pending',
      },
    });
    return {
      id: created.id.toString(),
      message: 'Application submitted',
    };
  }

  private parsePositiveInt(value: unknown, fallback: number): number {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return fallback;
    return Math.floor(n);
  }

  private isTruthyFlag(value: unknown): boolean {
    if (value === true || value === 1) return true;
    const text = String(value ?? '').trim().toLowerCase();
    return text === '1' || text === 'true' || text === 'yes';
  }

  private parseCsv(value?: string): string[] {
    return String(value ?? '')
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
  }

  private hideSuperAdminWhere(): Prisma.UserWhereInput {
    return {
      NOT: {
        access_roles: {
          is: {
            role_name: {
              equals: 'SuperAdmin',
              mode: 'insensitive',
            },
          },
        },
      },
    };
  }

  private buildUserStatusScopeWhere(
    statusScope?: string,
  ): Prisma.UserWhereInput | undefined {
    const scope = String(statusScope ?? 'active').trim().toLowerCase();
    if (scope === 'all') return undefined;
    if (scope === 'expired_inactive') {
      return {
        OR: [
          { status: { equals: 'Expired', mode: 'insensitive' } },
          { status: { equals: 'Inactive', mode: 'insensitive' } },
        ],
      };
    }
    return { status: { equals: 'Active', mode: 'insensitive' } };
  }

  private buildUserKeywordWhere(q?: string): Prisma.UserWhereInput | undefined {
    const keyword = String(q ?? '').trim();
    if (!keyword) return undefined;
    return {
      OR: [
        { corpId: { contains: keyword, mode: 'insensitive' } },
        { firstName: { contains: keyword, mode: 'insensitive' } },
        { lastName: { contains: keyword, mode: 'insensitive' } },
        { employeeNo: { contains: keyword, mode: 'insensitive' } },
        { rank: { contains: keyword, mode: 'insensitive' } },
        { email: { contains: keyword, mode: 'insensitive' } },
        { contact: { contains: keyword, mode: 'insensitive' } },
        {
          department: {
            is: { department_name: { contains: keyword, mode: 'insensitive' } },
          },
        },
        {
          access_roles: {
            is: { role_name: { contains: keyword, mode: 'insensitive' } },
          },
        },
      ],
    };
  }

  private buildUserColumnFilterWhere(
    departments?: string,
    roles?: string,
  ): Prisma.UserWhereInput | undefined {
    const deps = this.parseCsv(departments);
    const roleNames = this.parseCsv(roles);
    const parts: Prisma.UserWhereInput[] = [];
    if (deps.length) {
      parts.push({
        department: { is: { department_name: { in: deps } } },
      });
    }
    if (roleNames.length) {
      parts.push({
        access_roles: { is: { role_name: { in: roleNames } } },
      });
    }
    if (!parts.length) return undefined;
    return parts.length === 1 ? parts[0] : { AND: parts };
  }

  private buildUserListWhere(
    _auth: { isSuperAdmin?: boolean; role?: string } | undefined,
    query: ListUsersQuery,
    options?: { applyColumnFilters?: boolean },
  ): Prisma.UserWhereInput {
    const and: Prisma.UserWhereInput[] = [];
    // SuperAdmin accounts are managed on Administrator > SuperAdmins only
    and.push(this.hideSuperAdminWhere());
    const statusWhere = this.buildUserStatusScopeWhere(query.statusScope);
    if (statusWhere) and.push(statusWhere);
    const keywordWhere = this.buildUserKeywordWhere(query.q);
    if (keywordWhere) and.push(keywordWhere);
    if (options?.applyColumnFilters !== false) {
      const columnWhere = this.buildUserColumnFilterWhere(
        query.departments,
        query.roles,
      );
      if (columnWhere) and.push(columnWhere);
    }
    if (!and.length) return {};
    return and.length === 1 ? and[0] : { AND: and };
  }

  private buildUserOrderBy(
    query: ListUsersQuery,
  ): Prisma.UserOrderByWithRelationInput[] {
    const sortBy = String(query.sortBy ?? '').trim();
    const sortOrder =
      String(query.sortOrder ?? '').trim().toLowerCase() === 'asc' ? 'asc' : 'desc';
    const tieBreaker: Prisma.UserOrderByWithRelationInput = { id: 'asc' };
    // Keep null timestamps at the bottom for both directions so "desc" shows
    // newest real logins first (matches prior client sort treating null as 0).
    const dateOrder = (
      field: 'lastLoginTime' | 'inactiveTime',
    ): Prisma.UserOrderByWithRelationInput => ({
      [field]: { sort: sortOrder, nulls: 'last' },
    });
    switch (sortBy) {
      case 'corpId':
        return [{ corpId: sortOrder }, tieBreaker];
      case 'department':
        return [{ department: { department_name: sortOrder } }, tieBreaker];
      case 'role':
        return [{ access_roles: { role_name: sortOrder } }, tieBreaker];
      case 'status':
        return [{ status: sortOrder }, tieBreaker];
      case 'lastLoginTime':
        return [dateOrder('lastLoginTime'), tieBreaker];
      case 'inactiveTime':
        return [dateOrder('inactiveTime'), tieBreaker];
      case 'inactivedBy':
        return [{ inactivedBy: sortOrder }, tieBreaker];
      case 'evQuota':
      case 'venueQuota':
        // 已用为实时 COUNT，不能按 user.used_quota_* 排；listUsers 内内存排序
        return [{ id: 'asc' }];
      default:
        return [{ id: 'asc' }];
    }
  }

  private isQuotaSortBy(sortBy: string): boolean {
    return (
      sortBy === 'evQuota' ||
      sortBy === 'venueQuota' ||
      sortBy === 'venueQuotaNext'
    );
  }

  private compareQuotaLimit(
    a: number | null | undefined,
    b: number | null | undefined,
  ): number {
    const norm = (v: number | null | undefined) =>
      Number(v) === -1 ? Number.POSITIVE_INFINITY : Number(v ?? 0);
    return norm(a) - norm(b);
  }

  private sortUsersByCurrentYearQuota<
    T extends {
      id: string;
      usedQuotaEv?: number | null;
      annualQuotaEv?: number | null;
      usedQuotaVenue?: number | null;
      annualQuotaVenue?: number | null;
      usedQuotaVenueNext?: number | null;
      annualQuotaVenueNext?: number | null;
    },
  >(items: T[], sortBy: string, sortOrder: 'asc' | 'desc'): T[] {
    const dir = sortOrder === 'asc' ? 1 : -1;
    return [...items].sort((left, right) => {
      if (sortBy === 'evQuota') {
        const usedDiff =
          Number(left.usedQuotaEv ?? 0) - Number(right.usedQuotaEv ?? 0);
        if (usedDiff !== 0) return usedDiff * dir;
        const limitDiff = this.compareQuotaLimit(
          left.annualQuotaEv,
          right.annualQuotaEv,
        );
        if (limitDiff !== 0) return limitDiff * dir;
      } else if (sortBy === 'venueQuota') {
        const usedDiff =
          Number(left.usedQuotaVenue ?? 0) - Number(right.usedQuotaVenue ?? 0);
        if (usedDiff !== 0) return usedDiff * dir;
        const limitDiff = this.compareQuotaLimit(
          left.annualQuotaVenue,
          right.annualQuotaVenue,
        );
        if (limitDiff !== 0) return limitDiff * dir;
      } else if (sortBy === 'venueQuotaNext') {
        const usedDiff =
          Number(left.usedQuotaVenueNext ?? 0) -
          Number(right.usedQuotaVenueNext ?? 0);
        if (usedDiff !== 0) return usedDiff * dir;
        const limitDiff = this.compareQuotaLimit(
          left.annualQuotaVenueNext,
          right.annualQuotaVenueNext,
        );
        if (limitDiff !== 0) return limitDiff * dir;
      }
      return Number(left.id) - Number(right.id);
    });
  }

  private async buildUserFilterOptions(where: Prisma.UserWhereInput) {
    const rows = await this.prisma.user.findMany({
      where,
      select: {
        department: { select: { department_name: true } },
        access_roles: { select: { role_name: true } },
      },
    });
    const departments = new Set<string>();
    const roles = new Set<string>();
    for (const row of rows) {
      const dep = String(row.department?.department_name ?? '').trim();
      if (dep) departments.add(dep);
      const role = String(row.access_roles?.role_name ?? '').trim();
      if (role) roles.add(role);
    }
    return {
      departments: [...departments].sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: 'base' }),
      ),
      roles: [...roles].sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: 'base' }),
      ),
    };
  }

  async listUsers(
    auth?: { isSuperAdmin?: boolean; role?: string },
    query: ListUsersQuery = {},
  ) {
    const wantAll = this.isTruthyFlag(query.all);
    const includeOptions = this.isTruthyFlag(query.includeOptions);
    const page = this.parsePositiveInt(query.page, 1);
    const pageSize = Math.min(
      this.parsePositiveInt(query.pageSize, 20),
      wantAll ? MAX_EXPORT_SIZE : MAX_PAGE_SIZE,
    );
    const where = this.buildUserListWhere(auth, query);
    const sortBy = String(query.sortBy ?? '').trim();
    const sortOrder =
      String(query.sortOrder ?? '').trim().toLowerCase() === 'asc' ? 'asc' : 'desc';
    const skip = wantAll ? 0 : (page - 1) * pageSize;
    const take: number = wantAll ? MAX_EXPORT_SIZE : pageSize;
    const quotaSort = this.isQuotaSortBy(sortBy);

    const filterOptionsPromise = includeOptions
      ? this.buildUserFilterOptions(
          this.buildUserListWhere(auth, query, { applyColumnFilters: false }),
        )
      : Promise.resolve(undefined);

    if (quotaSort) {
      // 按当前年 COUNT / 有效上限内存排序后再分页（用户量通常数百级）
      const [total, allRows, filterOptions] = await Promise.all([
        this.prisma.user.count({ where }),
        this.prisma.user.findMany({
          where,
          orderBy: [{ id: 'asc' }],
          take: MAX_EXPORT_SIZE,
          select: userSelect,
        }),
        filterOptionsPromise,
      ]);
      const mapped = await this.attachCurrentYearQuota(allRows);
      const sorted = this.sortUsersByCurrentYearQuota(mapped, sortBy, sortOrder);
      const pageRows = wantAll
        ? sorted.slice(0, MAX_EXPORT_SIZE)
        : sorted.slice(skip, skip + pageSize);
      return {
        items: pageRows,
        total,
        page: wantAll ? 1 : page,
        pageSize: wantAll ? pageRows.length : pageSize,
        quotaYear: getAppCalendarYear(),
        nextQuotaYear: getAppCalendarYear() + 1,
        ...(filterOptions ? { filterOptions } : {}),
      };
    }

    const orderBy = this.buildUserOrderBy(query);
    const [total, rows, filterOptions] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy,
        skip,
        take,
        select: userSelect,
      }),
      filterOptionsPromise,
    ]);

    const items = await this.attachCurrentYearQuota(rows);
    return {
      items,
      total,
      page: wantAll ? 1 : page,
      pageSize: wantAll ? rows.length : pageSize,
      quotaYear: getAppCalendarYear(),
      nextQuotaYear: getAppCalendarYear() + 1,
      ...(filterOptions ? { filterOptions } : {}),
    };
  }

  async listUserOwnerOptions(
    auth: { isSuperAdmin?: boolean; role?: string } | undefined,
    keyword?: string,
    page: number = 1,
    pageSize: number = 20,
    scopeRaw?: string,
  ) {
    const q = String(keyword ?? '').trim();
    const scope = String(scopeRaw ?? '').trim().toLowerCase();
    const venueOwnerScope = scope === 'venue';
    const evOwnerScope = scope === 'ev';
    const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
    const safePageSize = Number.isFinite(pageSize) ? Math.min(100, Math.max(1, Math.floor(pageSize))) : 20;
    const skip = (safePage - 1) * safePageSize;

    const hideSuperAdmin =
      venueOwnerScope ||
      evOwnerScope ||
      !isSuperAdminAuth(auth);

    const and: Prisma.UserWhereInput[] = [{ status: 'Active' }];
    if (q) {
      and.push({
        OR: [
          { firstName: { contains: q, mode: 'insensitive' } },
          { lastName: { contains: q, mode: 'insensitive' } },
          { corpId: { contains: q, mode: 'insensitive' } },
          { employeeNo: { contains: q, mode: 'insensitive' } },
        ],
      });
    }
    if (hideSuperAdmin) {
      and.push({
        NOT: {
          access_roles: {
            is: {
              role_name: {
                equals: 'SuperAdmin',
                mode: 'insensitive',
              },
            },
          },
        },
      });
    }
    // Venue / EV 选人：按角色额度筛选（>0 或 -1 无限），与 Access Right 中角色权限一致
    if (venueOwnerScope) {
      and.push({
        access_roles: {
          is: {
            OR: [
              { annual_venue_quota: { gt: 0 } },
              { annual_venue_quota: -1 },
            ],
          },
        },
      });
    }
    if (evOwnerScope) {
      and.push({
        access_roles: {
          is: {
            OR: [
              { annual_ev_quota: { gt: 0 } },
              { annual_ev_quota: -1 },
            ],
          },
        },
      });
    }

    const where: Prisma.UserWhereInput =
      and.length === 1 ? and[0] : { AND: and };

    // 按展示名 A-Z 分页：优先让仅有 lastName（firstName 为空）的账号尽早进入前几页，
    // 避免大量 Chan 姓把 “common” 挤出首屏；前端再按完整展示名重排。
    const rows = await this.prisma.user.findMany({
      where,
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }, { corpId: 'asc' }],
      skip,
      take: safePageSize + 1,
      select: {
        id: true,
        corpId: true,
        firstName: true,
        lastName: true,
        status: true,
      },
    });

    const hasMore = rows.length > safePageSize;
    const items = (hasMore ? rows.slice(0, safePageSize) : rows).map((u) => ({
      id: u.id.toString(),
      corpId: u.corpId,
      name: formatUserDisplayName(u),
      firstName: u.firstName ?? '',
      lastName: u.lastName ?? '',
      status: this.statusFromDb(u.status),
    }));

    return {
      items,
      page: safePage,
      pageSize: safePageSize,
      hasMore,
    };
  }

  async getUser(id: string, _auth?: { isSuperAdmin?: boolean; role?: string }) {
    const bid = BigInt(id);
    const user = await this.prisma.user.findUnique({
      where: { id: bid },
      select: userSelect,
    });
    if (!user) throw new NotFoundException('User not found');
    if (isSuperAdminRole(user.access_roles?.role_name ?? '')) {
      throw new NotFoundException('User not found');
    }
    const [mapped] = await this.attachCurrentYearQuota([user]);
    return mapped;
  }

  /** 该用户在指定自然年是否至少有一条 EV 或 Venue 预订（任意状态） */
  private async userHasBookingInYear(
    userId: bigint,
    year: number,
  ): Promise<boolean> {
    const { start, endExclusive } = yearDateBounds(year);
    const [evHit, venueHit] = await Promise.all([
      this.prisma.evBookings.findFirst({
        where: {
          bookingDate: { gte: start, lt: endExclusive },
          licensePlate: { user_id: userId },
        },
        select: { id: true },
      }),
      this.prisma.venueBookings.findFirst({
        where: {
          reservedByUserId: userId,
          bookingDate: { gte: start, lt: endExclusive },
        },
        select: { id: true },
      }),
    ]);
    return Boolean(evHit || venueHit);
  }

  /**
   * 返回当前年、下一年，以及之后已有预订记录的年份额度。
   * 已用为实时 COUNT；上限为按年覆盖或默认 annualQuota。
   */
  async getUserYearlyQuotas(
    id: string,
    auth?: { isSuperAdmin?: boolean; role?: string },
  ) {
    const bid = BigInt(id);
    await this.assertTargetUserVisibleToActor(bid, auth);
    const user = await this.prisma.user.findUnique({
      where: { id: bid },
      select: {
        id: true,
        annualQuotaEv: true,
        annualQuotaVenue: true,
        access_roles: { select: { role_name: true } },
      },
    });
    if (!user) throw new NotFoundException('User not found');
    if (isSuperAdminRole(user.access_roles?.role_name ?? '')) {
      throw new NotFoundException('User not found');
    }

    const currentYear = getAppCalendarYear();
    const { start: fromDate } = yearDateBounds(currentYear);

    const [overrides, evYearRows, venueYearRows] = await Promise.all([
      this.prisma.userYearlyQuotas.findMany({
        where: { userId: bid, year: { gte: currentYear } },
        select: {
          year: true,
          annualQuotaEv: true,
          annualQuotaVenue: true,
        },
      }),
      this.prisma.$queryRaw<Array<{ y: number }>>`
        SELECT DISTINCT EXTRACT(YEAR FROM b.booking_date)::int AS y
        FROM ev_bookings b
        INNER JOIN license_plates lp ON lp.id = b.license_plate_id
        WHERE lp.user_id = ${bid}
          AND b.booking_date >= ${fromDate}
        ORDER BY y ASC
      `,
      this.prisma.$queryRaw<Array<{ y: number }>>`
        SELECT DISTINCT EXTRACT(YEAR FROM v.booking_date)::int AS y
        FROM venue_bookings v
        WHERE v.reserved_by = ${bid}
          AND v.booking_date >= ${fromDate}
        ORDER BY y ASC
      `,
    ]);

    // 当前年 + 下一年始终可展示/编辑；其余仅保留已有预订的年份
    const bookingYearSet = new Set<number>();
    for (const row of evYearRows) {
      if (Number.isFinite(row.y) && row.y >= currentYear) bookingYearSet.add(row.y);
    }
    for (const row of venueYearRows) {
      if (Number.isFinite(row.y) && row.y >= currentYear) bookingYearSet.add(row.y);
    }
    const yearSet = new Set<number>([
      currentYear,
      currentYear + 1,
      ...bookingYearSet,
    ]);

    const years = [...yearSet].sort((a, b) => a - b);
    const overrideByYear = new Map(
      overrides.map((o) => [o.year, o] as const),
    );

    const defaultEv = user.annualQuotaEv ?? 0;
    const defaultVenue = user.annualQuotaVenue ?? 0;

    const items = await Promise.all(
      years.map(async (year) => {
        const override = overrideByYear.get(year);
        const [usedEv, usedVenue] = await Promise.all([
          countEvUsedForYear(this.prisma, bid, year),
          countVenueUsedForYear(this.prisma, bid, year),
        ]);
        const annualQuotaEv =
          override?.annualQuotaEv !== undefined &&
          override?.annualQuotaEv !== null
            ? override.annualQuotaEv
            : user.annualQuotaEv;
        const annualQuotaVenue =
          override?.annualQuotaVenue !== undefined &&
          override?.annualQuotaVenue !== null
            ? override.annualQuotaVenue
            : user.annualQuotaVenue;
        const hasCustomEvLimit = Boolean(
          override && Number(annualQuotaEv ?? 0) !== Number(defaultEv),
        );
        const hasCustomVenueLimit = Boolean(
          override && Number(annualQuotaVenue ?? 0) !== Number(defaultVenue),
        );
        const hasCustomLimit = hasCustomEvLimit || hasCustomVenueLimit;
        return {
          year,
          usedEv,
          usedVenue,
          annualQuotaEv,
          annualQuotaVenue,
          /** 该年 EV / Venue 是否各自与默认不同（分别打 custom 标签） */
          hasCustomEvLimit,
          hasCustomVenueLimit,
          hasCustomLimit,
          hasOverride: hasCustomLimit,
          hasBooking: bookingYearSet.has(year) || usedEv > 0 || usedVenue > 0,
          isCurrentYear: year === currentYear,
          isNextYear: year === currentYear + 1,
        };
      }),
    );

    return {
      userId: id,
      currentYear,
      nextYear: currentYear + 1,
      defaultAnnualQuotaEv: user.annualQuotaEv,
      defaultAnnualQuotaVenue: user.annualQuotaVenue,
      years: items,
    };
  }

  async upsertUserYearlyQuota(
    id: string,
    dto: UpsertYearlyQuotaDto,
    auth?: { isSuperAdmin?: boolean; role?: string },
  ) {
    const bid = BigInt(id);
    await this.assertTargetUserVisibleToActor(bid, auth);
    const year = Number(dto.year);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      throw new BadRequestException('Invalid year');
    }

    const currentYear = getAppCalendarYear();
    if (year < currentYear) {
      throw new BadRequestException(
        'Cannot change quota for past years.',
      );
    }

    // 当前年与下一年可直接改；更远的年份仍需已有预订
    if (year > currentYear + 1) {
      const hasBooking = await this.userHasBookingInYear(bid, year);
      if (!hasBooking) {
        throw new BadRequestException(
          'Quota can only be changed for years that already have at least one booking.',
        );
      }
    }

    const user = await this.prisma.user.findUnique({
      where: { id: bid },
      select: { id: true, annualQuotaEv: true, annualQuotaVenue: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const existing = await this.prisma.userYearlyQuotas.findUnique({
      where: { userId_year: { userId: bid, year } },
    });

    const nextEv =
      dto.annualQuotaEV !== undefined
        ? dto.annualQuotaEV
        : (existing?.annualQuotaEv ?? user.annualQuotaEv);
    const nextVenue =
      dto.annualQuotaVenue !== undefined
        ? dto.annualQuotaVenue
        : (existing?.annualQuotaVenue ?? user.annualQuotaVenue);

    const defaultEv = user.annualQuotaEv ?? 0;
    const defaultVenue = user.annualQuotaVenue ?? 0;
    const sameAsDefault =
      Number(nextEv ?? 0) === Number(defaultEv) &&
      Number(nextVenue ?? 0) === Number(defaultVenue);

    // 改回与默认一致：删除按年覆盖，不再显示 custom
    if (sameAsDefault) {
      if (existing) {
        await this.prisma.userYearlyQuotas.delete({
          where: { userId_year: { userId: bid, year } },
        });
      }
      return this.getUserYearlyQuotas(id, auth);
    }

    await this.prisma.userYearlyQuotas.upsert({
      where: { userId_year: { userId: bid, year } },
      create: {
        userId: bid,
        year,
        annualQuotaEv: nextEv ?? 0,
        annualQuotaVenue: nextVenue ?? 0,
      },
      update: {
        annualQuotaEv: nextEv ?? 0,
        annualQuotaVenue: nextVenue ?? 0,
      },
    });

    return this.getUserYearlyQuotas(id, auth);
  }

  private readonly superAdminSelect = {
    id: true,
    corpId: true,
    firstName: true,
    lastName: true,
    email: true,
    status: true,
    createdAt: true,
  } as const;

  private mapSuperAdminRow(u: {
    id: bigint;
    corpId: string;
    firstName: string | null;
    lastName: string | null;
    email: string | null;
    status: string | null;
    createdAt: Date | null;
  }) {
    return {
      id: String(u.id),
      corpId: u.corpId,
      firstName: u.firstName ?? '',
      lastName: u.lastName ?? '',
      email: u.email ?? '',
      status: u.status ?? '',
      createdAt: u.createdAt?.toISOString?.() ?? null,
      displayName: formatUserDisplayName(u),
    };
  }

  private async assertTargetIsSuperAdmin(id: bigint) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        corpId: true,
        status: true,
        access_roles: { select: { role_name: true } },
      },
    });
    if (!user || !isSuperAdminRole(user.access_roles?.role_name)) {
      throw new NotFoundException('SuperAdmin not found');
    }
    return user;
  }

  private assertNotSelfSuperAdminAction(
    targetId: bigint,
    auth: { sub?: unknown } | null | undefined,
    action: 'delete' | 'deactivate',
  ) {
    const sub = String(auth?.sub ?? '').trim();
    if (sub && sub === String(targetId)) {
      throw new BadRequestException(
        action === 'delete'
          ? 'You cannot delete your own SuperAdmin account'
          : 'You cannot deactivate your own SuperAdmin account',
      );
    }
  }

  private async assertOtherActiveSuperAdminRemains(excludeId: bigint) {
    const remaining = await this.prisma.user.count({
      where: {
        id: { not: excludeId },
        status: { equals: 'Active', mode: 'insensitive' },
        access_roles: {
          is: { role_name: { equals: 'SuperAdmin', mode: 'insensitive' } },
        },
      },
    });
    if (remaining < 1) {
      throw new BadRequestException(
        'At least one Active SuperAdmin account must remain',
      );
    }
  }

  /** SuperAdmin only: list SuperAdmin accounts */
  async listSuperAdmins() {
    const rows = await this.prisma.user.findMany({
      where: {
        access_roles: {
          is: { role_name: { equals: 'SuperAdmin', mode: 'insensitive' } },
        },
      },
      orderBy: { id: 'asc' },
      select: this.superAdminSelect,
    });
    return rows.map((u) => this.mapSuperAdminRow(u));
  }

  /** SuperAdmin only: create another SuperAdmin account */
  async createSuperAdmin(
    dto: CreateSuperAdminDto,
    auth?: { isSuperAdmin?: boolean; role?: string },
  ) {
    if (!isSuperAdminAuth(auth)) {
      throw new ForbiddenException('SuperAdmin access required');
    }

    const corpId = await this.normalizeCorpId(dto.corpId);

    const role = await this.prisma.access_roles.findFirst({
      where: { role_name: { equals: 'SuperAdmin', mode: 'insensitive' } },
    });
    if (!role) {
      throw new BadRequestException('SuperAdmin role is not configured');
    }

    const id = await this.nextUserId();
    const firstName = String(dto.firstName ?? '').trim();
    const lastName = String(dto.lastName ?? '').trim() || 'SuperAdmin';
    const email = String(dto.email ?? '').trim() || null;

    try {
      const created = await this.prisma.user.create({
        data: {
          id,
          corpId,
          password: bcrypt.hashSync(dto.password, 10),
          firstName,
          lastName,
          email,
          accessRoleId: role.id,
          annualQuotaEv: -1,
          usedQuotaEv: 0,
          annualQuotaVenue: -1,
          usedQuotaVenue: 0,
          status: 'Active',
        },
        select: this.superAdminSelect,
      });
      return this.mapSuperAdminRow(created);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('CORP User ID already exists');
      }
      throw e;
    }
  }

  /** SuperAdmin only: update another SuperAdmin account */
  async updateSuperAdmin(
    id: string,
    dto: UpdateSuperAdminDto,
    auth?: { isSuperAdmin?: boolean; role?: string; sub?: unknown },
  ) {
    if (!isSuperAdminAuth(auth)) {
      throw new ForbiddenException('SuperAdmin access required');
    }
    const bid = BigInt(id);
    await this.assertTargetIsSuperAdmin(bid);

    const data: Prisma.UserUncheckedUpdateInput = {};
    if (dto.corpId !== undefined) {
      data.corpId = await this.normalizeCorpId(dto.corpId);
    }
    if (dto.firstName !== undefined) {
      data.firstName = String(dto.firstName ?? '').trim();
    }
    if (dto.lastName !== undefined) {
      data.lastName = String(dto.lastName ?? '').trim() || 'SuperAdmin';
    }
    if (dto.email !== undefined) {
      data.email = String(dto.email ?? '').trim() || null;
    }
    const password = String(dto.password ?? '').trim();
    if (password) {
      data.password = bcrypt.hashSync(password, 10);
    }

    try {
      const updated = await this.prisma.user.update({
        where: { id: bid },
        data,
        select: this.superAdminSelect,
      });
      return this.mapSuperAdminRow(updated);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('CORP User ID already exists');
      }
      throw e;
    }
  }

  /** SuperAdmin only: activate / deactivate a SuperAdmin account */
  async updateSuperAdminStatus(
    id: string,
    statusFe: string,
    auth?: { isSuperAdmin?: boolean; role?: string; sub?: unknown },
  ) {
    if (!isSuperAdminAuth(auth)) {
      throw new ForbiddenException('SuperAdmin access required');
    }
    const bid = BigInt(id);
    const target = await this.assertTargetIsSuperAdmin(bid);
    const nextStatusDb = this.statusToDb(statusFe);
    if (nextStatusDb !== 'Active' && nextStatusDb !== 'Inactive') {
      throw new BadRequestException('Status must be Active or Inactive');
    }

    const wasActive = String(target.status ?? '').toLowerCase() === 'active';
    if (nextStatusDb === 'Inactive' && wasActive) {
      this.assertNotSelfSuperAdminAction(bid, auth, 'deactivate');
      await this.assertOtherActiveSuperAdminRemains(bid);
    }

    const actorName =
      nextStatusDb === 'Inactive'
        ? await this.resolveActorDisplayName(auth)
        : null;
    const data: Prisma.UserUpdateInput = { status: nextStatusDb };
    Object.assign(data, this.inactiveFieldsForStatus(statusFe, actorName));

    const updated = await this.prisma.user.update({
      where: { id: bid },
      data,
      select: this.superAdminSelect,
    });
    return this.mapSuperAdminRow(updated);
  }

  /** SuperAdmin only: delete a SuperAdmin account */
  async deleteSuperAdmin(
    id: string,
    auth?: { isSuperAdmin?: boolean; role?: string; sub?: unknown },
  ) {
    if (!isSuperAdminAuth(auth)) {
      throw new ForbiddenException('SuperAdmin access required');
    }
    const bid = BigInt(id);
    const target = await this.assertTargetIsSuperAdmin(bid);
    this.assertNotSelfSuperAdminAction(bid, auth, 'delete');
    if (String(target.status ?? '').toLowerCase() === 'active') {
      await this.assertOtherActiveSuperAdminRemains(bid);
    }

    try {
      await this.prisma.user.delete({ where: { id: bid } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') {
        throw new NotFoundException('SuperAdmin not found');
      }
      throw e;
    }
    return { ok: true };
  }

  async createUser(
    dto: CreateUserDto,
    auth?: { isSuperAdmin?: boolean; role?: string; sub?: unknown },
  ) {
    const corpId = await this.normalizeCorpId(dto.corpId);
    const departmentId = await this.resolveDepartmentId(dto.department);
    const accessRoleId = await this.resolveAccessRoleId(dto.role);
    this.assertCanAssignRole(dto.role, auth);
    const id = await this.nextUserId();
    const statusDb = this.statusToDb(dto.status);
    if (statusDb === 'Active') {
      await this.assertActiveUserCapacityAvailable({ roleName: dto.role });
    }
    const plateNumber = this.normalizeCarPlateNo(dto.carPlateNo);
    const inactivedBy =
      statusDb === 'Inactive' ? await this.resolveActorDisplayName(auth) : null;
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            id,
            corpId,
            password: bcrypt.hashSync(dto.password, 10),
            firstName: String(dto.firstName ?? '').trim(),
            lastName: dto.lastName.trim(),
            employeeNo: dto.employeeNo?.trim() || null,
            rank: dto.rank?.trim() || null,
            email: dto.email?.trim() || null,
            contact: dto.contact?.trim() || null,
            departmentId,
            accessRoleId,
            annualQuotaEv: dto.annualQuotaEV ?? 30,
            usedQuotaEv: 0,
            annualQuotaVenue: dto.annualQuotaVenue ?? 30,
            usedQuotaVenue: 0,
            status: statusDb,
            ...(statusDb === 'Inactive'
              ? { inactiveTime: new Date(), inactivedBy }
              : {}),
          },
          select: userSelect,
        });
        if (plateNumber) {
          await this.createLinkedLicensePlate(tx, id, plateNumber);
        }
        return user;
      });
      const [mapped] = await this.attachCurrentYearQuota([created]);
      return mapped;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const target = Array.isArray(e.meta?.target)
          ? e.meta.target.join(',')
          : String(e.meta?.target ?? '');
        if (target.toLowerCase().includes('plate')) {
          throw new ConflictException('License plate already exists');
        }
        throw new ConflictException('CORP User ID already exists');
      }
      throw e;
    }
  }

  async updateUser(
    id: string,
    dto: UpdateUserDto,
    auth?: { isSuperAdmin?: boolean; role?: string; sub?: unknown },
  ) {
    const bid = BigInt(id);
    await this.assertTargetUserVisibleToActor(bid, auth);

    const data: Prisma.UserUncheckedUpdateInput = {};
    if (dto.corpId !== undefined) data.corpId = await this.normalizeCorpId(dto.corpId);
    if (dto.firstName !== undefined) data.firstName = dto.firstName.trim();
    if (dto.lastName !== undefined) data.lastName = dto.lastName.trim();
    if (dto.employeeNo !== undefined) data.employeeNo = String(dto.employeeNo ?? '').trim() || null;
    if (dto.rank !== undefined) data.rank = String(dto.rank ?? '').trim() || null;
    if (dto.contact !== undefined) data.contact = String(dto.contact ?? '').trim() || null;
    if (dto.email !== undefined) data.email = dto.email?.trim() || null;
    // 编辑用户表单改的是默认年额度；按年覆盖请走 upsertUserYearlyQuota
    if (dto.annualQuotaEV !== undefined) data.annualQuotaEv = dto.annualQuotaEV;
    if (dto.annualQuotaVenue !== undefined) data.annualQuotaVenue = dto.annualQuotaVenue;
    if (dto.status !== undefined) {
      const nextStatusDb = this.statusToDb(dto.status);
      if (nextStatusDb === 'Active') {
        const current = await this.prisma.user.findUnique({
          where: { id: bid },
          select: {
            status: true,
            access_roles: { select: { role_name: true } },
          },
        });
        const wasActive =
          String(current?.status ?? '').toLowerCase() === 'active';
        if (!wasActive) {
          const roleName =
            dto.role !== undefined
              ? dto.role
              : current?.access_roles?.role_name;
          await this.assertActiveUserCapacityAvailable({ roleName });
        }
      }
      data.status = nextStatusDb;
      const actorName =
        nextStatusDb === 'Inactive'
          ? await this.resolveActorDisplayName(auth)
          : null;
      Object.assign(data, this.inactiveFieldsForStatus(dto.status, actorName));
    }
    if (dto.password !== undefined && dto.password.trim() !== '') {
      data.password = bcrypt.hashSync(dto.password, 10);
    }
    if (dto.department !== undefined) {
      const trimmed = dto.department?.trim();
      const departmentId = trimmed ? await this.resolveDepartmentId(trimmed) : null;
      await this.prisma.$executeRaw`
        UPDATE "user" SET "department_id" = ${departmentId} WHERE "id" = ${bid}
      `;
    }
    if (dto.role !== undefined) {
      const trimmed = dto.role?.trim() ?? '';
      this.assertCanAssignRole(trimmed, auth);
      const accessRoleId = trimmed ? await this.resolveAccessRoleId(trimmed) : null;
      await this.prisma.$executeRaw`
        UPDATE "user" SET "access_role_id" = ${accessRoleId} WHERE "id" = ${bid}
      `;
    }

    try {
      const updated = await this.prisma.user.update({
        where: { id: bid },
        data,
        select: userSelect,
      });
      const [mapped] = await this.attachCurrentYearQuota([updated]);
      return mapped;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('CORP User ID already exists');
      }
      throw e;
    }
  }

  async deleteUser(id: string, auth?: { isSuperAdmin?: boolean; role?: string }) {
    const bid = BigInt(id);
    await this.assertTargetUserVisibleToActor(bid, auth);
    try {
      await this.prisma.user.delete({ where: { id: bid } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') {
        throw new NotFoundException('User not found');
      }
      throw e;
    }
    return { ok: true };
  }

  async replacePassword(id: string, plain: string, auth?: { isSuperAdmin?: boolean; role?: string }) {
    const bid = BigInt(id);
    await this.assertTargetUserVisibleToActor(bid, auth);
    await this.prisma.user.update({
      where: { id: bid },
      data: { password: bcrypt.hashSync(plain, 10) },
    });
    return { ok: true };
  }

  /**
   * 清除该用户全部「按年额度覆盖」，各年回退到默认 annualQuota。
   * 已用次数由预订推导，无法通过清零字段抹掉。
   */
  async resetUsedQuotas(id: string, auth?: { isSuperAdmin?: boolean; role?: string }) {
    const bid = BigInt(id);
    await this.assertTargetUserVisibleToActor(bid, auth);
    await this.prisma.userYearlyQuotas.deleteMany({ where: { userId: bid } });
    const updated = await this.prisma.user.findUnique({
      where: { id: bid },
      select: userSelect,
    });
    if (!updated) throw new NotFoundException('User not found');
    const [mapped] = await this.attachCurrentYearQuota([updated]);
    return mapped;
  }

  async updateStatus(
    id: string,
    statusFe: string,
    auth?: { isSuperAdmin?: boolean; role?: string; sub?: unknown },
  ) {
    const bid = BigInt(id);
    await this.assertTargetUserVisibleToActor(bid, auth);
    const nextStatusDb = this.statusToDb(statusFe);
    if (nextStatusDb === 'Active') {
      const current = await this.prisma.user.findUnique({
        where: { id: bid },
        select: {
          status: true,
          access_roles: { select: { role_name: true } },
        },
      });
      const wasActive =
        String(current?.status ?? '').toLowerCase() === 'active';
      if (!wasActive) {
        await this.assertActiveUserCapacityAvailable({
          roleName: current?.access_roles?.role_name,
        });
      }
    }
    const data: Prisma.UserUpdateInput = { status: nextStatusDb };
    const actorName =
      nextStatusDb === 'Inactive'
        ? await this.resolveActorDisplayName(auth)
        : null;
    Object.assign(data, this.inactiveFieldsForStatus(statusFe, actorName));
    const updated = await this.prisma.user.update({
      where: { id: bid },
      data,
      select: userSelect,
    });
    const [mapped] = await this.attachCurrentYearQuota([updated]);
    return mapped;
  }

  async listPendingUsers() {
    return this.listPendingUsersByStatus({ status: 'pending' });
  }

  private buildPendingKeywordWhere(
    q?: string,
  ): Prisma.pending_usersWhereInput | undefined {
    const keyword = String(q ?? '').trim();
    if (!keyword) return undefined;
    return {
      OR: [
        { corp_id: { contains: keyword, mode: 'insensitive' } },
        { first_name: { contains: keyword, mode: 'insensitive' } },
        { last_name: { contains: keyword, mode: 'insensitive' } },
        { employee_no: { contains: keyword, mode: 'insensitive' } },
        { email: { contains: keyword, mode: 'insensitive' } },
        { contact_no: { contains: keyword, mode: 'insensitive' } },
        { approver_name: { contains: keyword, mode: 'insensitive' } },
        { reject_reason: { contains: keyword, mode: 'insensitive' } },
        {
          departments: {
            is: { department_name: { contains: keyword, mode: 'insensitive' } },
          },
        },
      ],
    };
  }

  private buildPendingListWhere(
    query: ListPendingUsersQuery,
    options?: { applyColumnFilters?: boolean },
  ): Prisma.pending_usersWhereInput {
    const normalized = String(query.status ?? '').trim().toLowerCase();
    const statusMap: Record<string, string> = {
      pending: 'Pending',
      approved: 'Approved',
      rejected: 'Rejected',
    };
    const and: Prisma.pending_usersWhereInput[] = [];
    if (statusMap[normalized]) {
      and.push({ approval_status: statusMap[normalized] });
    }
    const keywordWhere = this.buildPendingKeywordWhere(query.q);
    if (keywordWhere) and.push(keywordWhere);
    if (options?.applyColumnFilters !== false) {
      const deps = this.parseCsv(query.departments);
      if (deps.length) {
        and.push({
          departments: { is: { department_name: { in: deps } } },
        });
      }
    }
    if (!and.length) return {};
    return and.length === 1 ? and[0] : { AND: and };
  }

  private buildPendingOrderBy(
    query: ListPendingUsersQuery,
  ): Prisma.pending_usersOrderByWithRelationInput[] {
    const sortBy = String(query.sortBy ?? '').trim();
    const sortOrder =
      String(query.sortOrder ?? '').trim().toLowerCase() === 'asc' ? 'asc' : 'desc';
    const tieBreaker: Prisma.pending_usersOrderByWithRelationInput = { id: 'asc' };
    const dateOrder = (
      field: 'submitted_at' | 'handled_at',
    ): Prisma.pending_usersOrderByWithRelationInput => ({
      [field]: { sort: sortOrder, nulls: 'last' },
    });
    switch (sortBy) {
      case 'corpId':
        return [{ corp_id: sortOrder }, tieBreaker];
      case 'department':
        return [{ departments: { department_name: sortOrder } }, tieBreaker];
      case 'submittedAt':
        return [dateOrder('submitted_at'), tieBreaker];
      case 'approvedAt':
      case 'rejectedAt':
        return [dateOrder('handled_at'), tieBreaker];
      case 'approvedBy':
      case 'rejectedBy':
        return [{ approver_name: sortOrder }, tieBreaker];
      case 'rejectReason':
        return [{ reject_reason: sortOrder }, tieBreaker];
      default:
        return [{ id: 'asc' }];
    }
  }

  private async buildPendingFilterOptions(where: Prisma.pending_usersWhereInput) {
    const rows = await this.prisma.pending_users.findMany({
      where,
      select: {
        departments: { select: { department_name: true } },
      },
    });
    const departments = new Set<string>();
    for (const row of rows) {
      const dep = String(row.departments?.department_name ?? '').trim();
      if (dep) departments.add(dep);
    }
    return {
      departments: [...departments].sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: 'base' }),
      ),
    };
  }

  async listPendingUsersByStatus(query: ListPendingUsersQuery = {}) {
    const wantAll = this.isTruthyFlag(query.all);
    const includeOptions = this.isTruthyFlag(query.includeOptions);
    const page = this.parsePositiveInt(query.page, 1);
    const pageSize = Math.min(
      this.parsePositiveInt(query.pageSize, 20),
      wantAll ? MAX_EXPORT_SIZE : MAX_PAGE_SIZE,
    );
    const where = this.buildPendingListWhere(query);
    const orderBy = this.buildPendingOrderBy(query);
    const skip = wantAll ? 0 : (page - 1) * pageSize;
    const take: number = wantAll ? MAX_EXPORT_SIZE : pageSize;

    const [total, rows, filterOptions] = await Promise.all([
      this.prisma.pending_users.count({ where }),
      this.prisma.pending_users.findMany({
        where,
        orderBy,
        skip,
        take,
        include: {
          departments: { select: { department_name: true } },
        },
      }),
      includeOptions
        ? this.buildPendingFilterOptions(
            this.buildPendingListWhere(query, { applyColumnFilters: false }),
          )
        : Promise.resolve(undefined),
    ]);

    return {
      items: rows.map((p) => this.mapPendingUser(p)),
      total,
      page: wantAll ? 1 : page,
      pageSize: wantAll ? rows.length : pageSize,
      ...(filterOptions ? { filterOptions } : {}),
    };
  }

  async approvePending(
    id: string,
    dto: ApprovePendingDto,
    approverSub: any,
    auth?: { isSuperAdmin?: boolean; role?: string },
  ) {
    const pid = BigInt(id);
    const approverUserId = this.parseApproverId(approverSub);
    const approver = await this.prisma.user.findUnique({
      where: { id: approverUserId },
      select: userDisplayNameSelect,
    });
    if (!approver) {
      throw new NotFoundException('Approver user not found');
    }
    const p = await this.prisma.pending_users.findUnique({ where: { id: pid } });
    if (!p) throw new NotFoundException('Pending user not found');
    if (p.approval_status !== 'Pending') {
      throw new BadRequestException('Pending user already handled');
    }

    const corpId = await this.normalizeCorpId(dto.corpId ?? p.corp_id);
    const firstName =
      dto.firstName !== undefined ? dto.firstName.trim() : (p.first_name ?? '');
    const lastName =
      dto.lastName !== undefined ? dto.lastName.trim() : (p.last_name ?? '');
    const employeeNo =
      dto.employeeNo !== undefined
        ? dto.employeeNo.trim() || null
        : p.employee_no;
    const rank =
      dto.rank !== undefined ? dto.rank.trim() || null : p.rank;
    const contact =
      dto.contact !== undefined
        ? dto.contact.trim() || null
        : p.contact_no?.trim() || null;
    const email =
      dto.email !== undefined
        ? dto.email.trim() || null
        : p.email?.trim() || null;
    const departmentId =
      dto.department !== undefined
        ? await this.resolveDepartmentId(dto.department)
        : p.department_id;
    const roleName = String(dto.role ?? '').trim();
    if (!roleName) {
      throw new BadRequestException('Role is required');
    }
    this.assertCanAssignRole(roleName, auth);
    const accessRoleId = await this.resolveAccessRoleId(roleName);

    await this.assertActiveUserCapacityAvailable({ roleName });

    const newId = await this.nextUserId();
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.user.create({
          data: {
            id: newId,
            corpId,
            password: bcrypt.hashSync(dto.password, 10),
            firstName,
            lastName,
            employeeNo,
            rank,
            email,
            contact,
            departmentId,
            accessRoleId,
            annualQuotaEv: dto.annualQuotaEV ?? 30,
            usedQuotaEv: 0,
            annualQuotaVenue: dto.annualQuotaVenue ?? 30,
            usedQuotaVenue: 0,
            status: 'Active',
          },
        });
        if (this.isEvBookingReason(p.reason)) {
          const plateNumber = this.normalizeCarPlateNo(
            dto.carPlateNo !== undefined ? dto.carPlateNo : p.car_plate_no,
          );
          if (!plateNumber) {
            throw new BadRequestException(
              'Car plate number is required for EV booking applications',
            );
          }
          await this.createLinkedLicensePlate(tx, newId, plateNumber);
        }
        await tx.pending_users.update({
          where: { id: pid },
          data: {
            approval_status: 'Approved',
            approver_user_id: approverUserId,
            approver_name: formatUserDisplayName(approver),
            reject_reason: null,
            handled_at: new Date(),
          },
        });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const target = Array.isArray(e.meta?.target)
          ? e.meta.target.join(',')
          : String(e.meta?.target ?? '');
        if (target.toLowerCase().includes('plate')) {
          throw new ConflictException('License plate already exists');
        }
        throw new ConflictException('User with this CORP User ID already exists');
      }
      throw e;
    }

    return this.getUser(newId.toString());
  }

  async rejectPending(id: string, approverSub: any, rejectReason?: string) {
    const pid = BigInt(id);
    const approverUserId = this.parseApproverId(approverSub);
    const approver = await this.prisma.user.findUnique({
      where: { id: approverUserId },
      select: userDisplayNameSelect,
    });
    if (!approver) {
      throw new NotFoundException('Approver user not found');
    }
    try {
      const updated = await this.prisma.pending_users.update({
        where: { id: pid },
        data: {
          approval_status: 'Rejected',
          approver_user_id: approverUserId,
          approver_name: formatUserDisplayName(approver),
          reject_reason: rejectReason?.trim() || null,
          handled_at: new Date(),
        },
      });
      if (updated.approval_status !== 'Rejected') {
        throw new NotFoundException('Pending user not found');
      }
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') {
        throw new NotFoundException('Pending user not found');
      }
      throw e;
    }
    return { ok: true };
  }
}
