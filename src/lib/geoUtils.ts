export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: [number, number][][];
}

export interface GeoJsonMultiPolygon {
  type: 'MultiPolygon';
  coordinates: [number, number][][][];
}

export type SupportedGeometry = GeoJsonPolygon | GeoJsonMultiPolygon;

export interface GeometryMetrics {
  geometryType: 'Polygon' | 'MultiPolygon';
  centroidLat: number;
  centroidLng: number;
  calculatedAreaSqm: number;
  perimeterMeters: number;
  vertexCount: number;
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
  geometry?: SupportedGeometry;
  metrics?: GeometryMetrics;
}

const EARTH_RADIUS_M = 6378137;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function haversineDistance(
  [lng1, lat1]: [number, number],
  [lng2, lat2]: [number, number]
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function ringAreaSqm(ring: [number, number][]): number {
  if (ring.length < 4) return 0;
  let total = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [lng1, lat1] = ring[i];
    const [lng2, lat2] = ring[i + 1];
    total +=
      toRad(lng2 - lng1) * (2 + Math.sin(toRad(lat1)) + Math.sin(toRad(lat2)));
  }
  return Math.abs((total * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
}

function ringPerimeterMeters(ring: [number, number][]): number {
  let perim = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    perim += haversineDistance(ring[i], ring[i + 1]);
  }
  return perim;
}

function isValidCoordPair(coord: unknown): coord is [number, number] {
  if (!Array.isArray(coord) || coord.length < 2) return false;
  const [lng, lat] = coord;
  if (typeof lng !== 'number' || typeof lat !== 'number') return false;
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return false;
  return lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90;
}

function normalizeRing(rawRing: unknown): [number, number][] | string {
  if (!Array.isArray(rawRing) || rawRing.length < 3) {
    return 'Each polygon ring must contain at least 3 coordinate pairs.';
  }
  const normalized: [number, number][] = [];
  for (const pt of rawRing) {
    if (!isValidCoordPair(pt)) {
      return 'Invalid WGS84 coordinate detected. Coordinates must be [longitude, latitude] with lng in [-180, 180] and lat in [-90, 90].';
    }
    normalized.push([Number(pt[0].toFixed(6)), Number(pt[1].toFixed(6))]);
  }
  const first = normalized[0];
  const last = normalized[normalized.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    normalized.push([first[0], first[1]]);
  }
  if (normalized.length < 4) {
    return 'A closed polygon ring requires at least 4 positions.';
  }
  return normalized;
}

export function validateAndComputeGeoJson(input: unknown): ValidationResult {
  if (!input || typeof input !== 'object') {
    return { valid: false, error: 'GeoJSON payload must be a JSON object.' };
  }

  let candidate: Record<string, unknown> = input as Record<string, unknown>;

  if (candidate.type === 'Feature') {
    if (!candidate.geometry || typeof candidate.geometry !== 'object') {
      return { valid: false, error: 'GeoJSON Feature is missing a valid geometry object.' };
    }
    candidate = candidate.geometry as Record<string, unknown>;
  } else if (candidate.type === 'FeatureCollection') {
    const features = candidate.features;
    if (!Array.isArray(features) || features.length === 0) {
      return { valid: false, error: 'GeoJSON FeatureCollection contains no features.' };
    }
    if (features.length === 1 && features[0]?.geometry) {
      candidate = features[0].geometry as Record<string, unknown>;
    } else {
      // Combine multiple Polygon features into a MultiPolygon automatically
      const polys: [number, number][][][] = [];
      for (const f of features) {
        const g = f?.geometry;
        if (!g) continue;
        if (g.type === 'Polygon') polys.push(g.coordinates);
        else if (g.type === 'MultiPolygon') polys.push(...g.coordinates);
      }
      if (polys.length === 0) {
        return {
          valid: false,
          error: 'FeatureCollection must contain Polygon or MultiPolygon geometries.',
        };
      }
      candidate = { type: 'MultiPolygon', coordinates: polys };
    }
  }

  if (candidate.type !== 'Polygon' && candidate.type !== 'MultiPolygon') {
    return {
      valid: false,
      error: `Unsupported geometry type "${String(candidate.type)}". Only Polygon and MultiPolygon are supported.`,
    };
  }

  if (!Array.isArray(candidate.coordinates) || candidate.coordinates.length === 0) {
    return { valid: false, error: 'Geometry coordinates array cannot be empty.' };
  }

  let normalizedGeom: SupportedGeometry;

  if (candidate.type === 'Polygon') {
    const rings: [number, number][][] = [];
    for (const rawRing of candidate.coordinates) {
      const res = normalizeRing(rawRing);
      if (typeof res === 'string') return { valid: false, error: res };
      rings.push(res);
    }
    normalizedGeom = { type: 'Polygon', coordinates: rings };
  } else {
    const polygons: [number, number][][][] = [];
    for (const rawPoly of candidate.coordinates) {
      if (!Array.isArray(rawPoly) || rawPoly.length === 0) {
        return { valid: false, error: 'MultiPolygon contains an empty polygon entry.' };
      }
      const rings: [number, number][][] = [];
      for (const rawRing of rawPoly) {
        const res = normalizeRing(rawRing);
        if (typeof res === 'string') return { valid: false, error: res };
        rings.push(res);
      }
      polygons.push(rings);
    }
    normalizedGeom = { type: 'MultiPolygon', coordinates: polygons };
  }

  const metrics = computeGeometryMetrics(normalizedGeom);
  if (metrics.calculatedAreaSqm < 1) {
    return {
      valid: false,
      error: 'Polygon encloses negligible area (< 1 m²). Check vertex coordinates.',
    };
  }

  return {
    valid: true,
    geometry: normalizedGeom,
    metrics,
  };
}

export function computeGeometryMetrics(geom: SupportedGeometry): GeometryMetrics {
  const polygons =
    geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;

  let totalArea = 0;
  let totalPerimeter = 0;
  let totalVertices = 0;
  let sumLat = 0;
  let sumLng = 0;
  let pointCount = 0;

  for (const poly of polygons) {
    poly.forEach((ring, ringIdx) => {
      const a = ringAreaSqm(ring);
      totalArea += ringIdx === 0 ? a : -a; // subtract interior holes if any
      totalPerimeter += ringPerimeterMeters(ring);
      const uniquePts = ring.length - 1;
      totalVertices += uniquePts;
      if (ringIdx === 0) {
        for (let i = 0; i < uniquePts; i++) {
          sumLng += ring[i][0];
          sumLat += ring[i][1];
          pointCount++;
        }
      }
    });
  }

  return {
    geometryType: geom.type,
    centroidLat: Number((pointCount > 0 ? sumLat / pointCount : 0).toFixed(6)),
    centroidLng: Number((pointCount > 0 ? sumLng / pointCount : 0).toFixed(6)),
    calculatedAreaSqm: Number(Math.max(totalArea, 0).toFixed(2)),
    perimeterMeters: Number(totalPerimeter.toFixed(2)),
    vertexCount: totalVertices,
  };
}
