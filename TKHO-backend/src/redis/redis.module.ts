import { Global, Module } from '@nestjs/common';
import { EvRedisCacheService } from './ev-redis-cache.service';
import { RedisService } from './redis.service';
import { VenueRedisCacheService } from './venue-redis-cache.service';

@Global()
@Module({
  providers: [RedisService, EvRedisCacheService, VenueRedisCacheService],
  exports: [RedisService, EvRedisCacheService, VenueRedisCacheService],
})
export class RedisModule {}
