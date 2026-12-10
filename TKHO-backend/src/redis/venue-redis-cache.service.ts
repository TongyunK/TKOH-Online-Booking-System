import { Injectable } from '@nestjs/common';
import { RedisService } from './redis.service';

const CALENDAR_VER_KEY = 'venue:calendar:ver';

@Injectable()
export class VenueRedisCacheService {
  constructor(private readonly redis: RedisService) {}

  private calendarTtlSec(): number {
    // 浏览日历时同月重复进入更易命中；写路径会 bump version 立即失效
    const n = Number(process.env.VENUE_CALENDAR_CACHE_TTL_SEC ?? 120);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 120;
  }

  private calendarKey(
    ver: string,
    view: string,
    start: string,
    end: string,
    roomType: string,
  ): string {
    return `venue:calendar:${ver}:${view}:${start}:${end}:${roomType || 'all'}`;
  }

  private async calendarVersion(): Promise<string> {
    if (!this.redis.isReady()) return '0';
    return (await this.redis.get(CALENDAR_VER_KEY)) ?? '0';
  }

  async getCalendarList<T = unknown>(
    view: string,
    start: string,
    end: string,
    roomType?: string,
  ): Promise<T | null> {
    if (!this.redis.isReady()) return null;
    const ver = await this.calendarVersion();
    const raw = await this.redis.get(
      this.calendarKey(ver, view, start, end, String(roomType ?? '')),
    );
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setCalendarList(
    view: string,
    start: string,
    end: string,
    roomType: string | undefined,
    payload: unknown,
  ): Promise<void> {
    if (!this.redis.isReady()) return;
    const ver = await this.calendarVersion();
    await this.redis.set(
      this.calendarKey(ver, view, start, end, String(roomType ?? '')),
      JSON.stringify(payload),
      this.calendarTtlSec(),
    );
  }

  /** 预订/审批/取消场地预订后调用，使日历列表缓存失效 */
  async bumpCalendarVersion(): Promise<void> {
    if (!this.redis.isReady()) return;
    await this.redis.incr(CALENDAR_VER_KEY);
  }
}
