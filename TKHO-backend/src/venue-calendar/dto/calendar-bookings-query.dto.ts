import { IsBoolean, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Transform, Type } from 'class-transformer';

function toOptionalBoolean(value: unknown): boolean | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (value === true || value === 'true' || value === '1' || value === 1) return true;
  if (value === false || value === 'false' || value === '0' || value === 0) return false;
  return undefined;
}

export class CalendarBookingsRangeQueryDto {
  @IsString()
  start!: string;

  @IsString()
  end!: string;

  @IsOptional()
  @IsString()
  roomType?: string;
}

export class CalendarBookingsDateQueryDto {
  @IsString()
  date!: string;

  @IsOptional()
  @IsString()
  roomType?: string;
}

export class CalendarBookingsWeekQueryDto {
  @IsString()
  weekStart!: string;

  @IsOptional()
  @IsString()
  roomType?: string;

  /** 周视图精简列表：不含预订人联系信息，悬停气泡再拉详情 */
  @IsOptional()
  @Transform(({ value }) => toOptionalBoolean(value))
  @IsBoolean()
  lite?: boolean;
}

export class CalendarBookingsMonthQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  month!: number;

  @IsOptional()
  @IsString()
  roomType?: string;

  /** 月格精简列表：不含预订人联系信息，悬停气泡再拉详情 */
  @IsOptional()
  @Transform(({ value }) => toOptionalBoolean(value))
  @IsBoolean()
  lite?: boolean;
}

export class RoomAvailabilityQueryDto {
  @IsString()
  roomId!: string;

  @IsString()
  date!: string;

  @IsString()
  startTime!: string;

  @IsString()
  endTime!: string;

  @IsOptional()
  @IsString()
  excludeBookingId?: string;
}
