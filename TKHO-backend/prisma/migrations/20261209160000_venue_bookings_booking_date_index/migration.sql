-- 加速 venue calendar 按日期范围扫描（month/week 网格查询）
CREATE INDEX IF NOT EXISTS "idx_venue_bookings_booking_date"
ON "venue_bookings" ("booking_date");
