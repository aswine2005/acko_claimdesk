import { Router } from "express";
import { db } from "../db/index.js";
import { validate } from "../middleware/validate.js";
import { garageQuerySchema } from "../validators/schemas.js";
import { haversineKm } from "../utils/geo.js";
import { serializeGarage } from "../services/claims.js";

const router = Router();

router.get("/meta", (req, res, next) => {
  try {
    const cities = db
      .prepare("SELECT DISTINCT city FROM garages ORDER BY city ASC")
      .all()
      .map((row) => row.city);
    const counts = db
      .prepare("SELECT network, COUNT(*) AS n FROM garages GROUP BY network")
      .all();
    const networkCount = counts.find((row) => row.network === 1)?.n || 0;
    const total = counts.reduce((sum, row) => sum + row.n, 0);
    res.json({ cities, total, network_count: networkCount });
  } catch (err) {
    next(err);
  }
});

router.get("/", validate(garageQuerySchema, "query"), (req, res, next) => {
  try {
    const q = req.validated.query;
    const where = [];
    const params = {};

    if (q.q) {
      where.push("(name LIKE @q OR city LIKE @q OR pincode LIKE @q OR address LIKE @q)");
      params.q = `%${q.q}%`;
    }
    if (q.city) {
      where.push("city = @city");
      params.city = q.city;
    }
    if (q.pincode) {
      where.push("pincode = @pincode");
      params.pincode = q.pincode;
    }
    if (q.network !== undefined) {
      where.push("network = @network");
      params.network = q.network === "true" ? 1 : 0;
    }

    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    let rows = db
      .prepare(
        `SELECT * FROM garages ${whereSql}
         ORDER BY network DESC, city ASC, name ASC LIMIT 400`
      )
      .all(params);

    const hasLocation = q.lat !== undefined && q.lng !== undefined;
    if (hasLocation) {
      rows = rows
        .map((row) => {
          if (row.latitude === null || row.longitude === null) return null;
          const distance = haversineKm(q.lat, q.lng, row.latitude, row.longitude);
          return { row, distance };
        })
        .filter((entry) => entry && entry.distance <= q.radius_km)
        .sort((a, b) => a.distance - b.distance)
        .map((entry) => ({ ...entry.row, __distance: entry.distance }));
    }

    const total = rows.length;
    const offset = (q.page - 1) * q.page_size;
    const pageRows = rows.slice(offset, offset + q.page_size);

    res.json({
      garages: pageRows.map((row) =>
        serializeGarage(row, hasLocation ? row.__distance : undefined)
      ),
      total,
      page: q.page,
      page_size: q.page_size,
      ...(hasLocation ? { center: { lat: q.lat, lng: q.lng, radius_km: q.radius_km } } : {}),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
