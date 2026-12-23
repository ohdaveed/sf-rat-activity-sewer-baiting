import { z } from 'zod';
import { zite } from 'zitejs/db';
import { signedInFn } from 'zitejs/start';
import { stringList } from './activity-map.server';
import { staffPestDetails } from './baiting-logic';

const PAGE_SIZE = 50;
const text = (value: unknown) => (value == null ? '' : value instanceof Date ? value.toISOString() : String(value));
const number = (value: unknown) => (value == null ? null : Number(value));

export const listMosquitoReports = signedInFn({ method: 'GET', description: 'Searches and pages mosquito reports logged by staff' })
  .validator(z.object({ page: z.number().int().min(0).max(100_000).default(0), query: z.string().trim().max(100).default('') }))
  .handler(async ({ data }) => {
    const search = data.query.toLowerCase();
    const has = (column: string) => `position($1 in lower(COALESCE(${column}, ''))) > 0`;
    // Archived complaints take their activity with them, as on the map and in Review.
    const where = `a."mosquitoReportType" IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "ActivityAreasComplaints" ac JOIN "Complaints" c ON c.id = ac."complaintsId" WHERE ac."activityAreasId" = a.id AND COALESCE(c."archived", false))
      AND ($1 = '' OR ${['a.location', 'a."standingWaterSource"', 'a."pesticideProduct"', 'a.details'].map(has).join(' OR ')}
        OR EXISTS (SELECT 1 FROM "ActivityAreasComplaints" ac JOIN "Complaints" c ON c.id = ac."complaintsId" WHERE ac."activityAreasId" = a.id AND ${has('c."complaintId"')}))`;
    const [page, count] = await Promise.all([
      zite.sql({
        query: `
          SELECT a.id::text AS id, a.location AS location, a."crossStreet" AS "crossStreet", a."zipCode" AS "zipCode",
            a.latitude AS latitude, a.longitude AS longitude, a.details AS details,
            a."pestsObserved" AS "pestsObserved", a."mosquitoReportType" AS "mosquitoReportType", a."mosquitoObservedAt" AS "mosquitoObservedAt",
            a."mosquitoStandingWater" AS "mosquitoStandingWater", a."standingWaterSource" AS "standingWaterSource",
            a."mosquitoLifeStage" AS "mosquitoLifeStage", a."mosquitoLevel" AS "mosquitoLevel",
            a."pesticideProduct" AS "pesticideProduct", a."pesticideAmount" AS "pesticideAmount", a."pesticideUnit" AS "pesticideUnit",
            u."name" AS "technicianName"
          FROM "ActivityAreas" a
          LEFT JOIN "ziteUsers" u ON u.id = a."addedBy"->>0
          WHERE ${where}
          ORDER BY a."mosquitoObservedAt" DESC NULLS LAST, a.id DESC
          LIMIT $2 OFFSET $3`,
        params: [search, PAGE_SIZE, data.page * PAGE_SIZE],
      }),
      zite.sql({ query: `SELECT COUNT(*) AS total FROM "ActivityAreas" a WHERE ${where}`, params: [search] }),
    ]);
    return {
      total: Number(count.rows[0]?.total ?? 0),
      pageSize: PAGE_SIZE,
      records: page.rows.map(row => ({
        id: text(row.id),
        location: text(row.location),
        crossStreet: text(row.crossStreet),
        zipCode: text(row.zipCode),
        latitude: number(row.latitude),
        longitude: number(row.longitude),
        reportType: text(row.mosquitoReportType),
        observedAt: text(row.mosquitoObservedAt),
        level: text(row.mosquitoLevel),
        // The page shows the level and report type as badges. Phones with the older form only say larvae in a catch basin.
        summary: staffPestDetails({ ...row, mosquitoLevel: '', mosquitoReportType: '', mosquitoLifeStage: stringList(row.mosquitoLifeStage) }, stringList(row.pestsObserved), '').find(line => line.startsWith('Mosquitoes: '))?.slice('Mosquitoes: '.length) ?? 'Larvae in a catch basin',
        notes: text(row.details),
        technicianName: text(row.technicianName),
      })),
    };
  });
