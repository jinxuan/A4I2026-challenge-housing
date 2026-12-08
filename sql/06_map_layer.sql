-- Map layer for the front end: one row per NYC tract with its shape and three
-- display fields. Read-only; creates nothing. No audit_* column is selected.
-- Export to sql/out/tracts.geojson with: python3 sql/export_map_layer.py
SELECT
  c.census_tract_geoid,
  -- 5 tracts store a stray LineString next to the polygon, which makes a
  -- GeometryCollection that map libraries fill badly. Keep only areal parts.
  ST_ASGEOJSON(ST_UNION(ARRAY(
    SELECT part FROM UNNEST(ST_DUMP(a.tract_geom)) AS part
    WHERE ST_DIMENSION(part) = 2
  ))) AS geometry_geojson,
  c.severe_rent_burden_rate,
  c.open_residential_311_count,
  c.silent_distress_flag
FROM a4i_housing.tract_context AS c
JOIN a4i_housing.acs_tract_housing_tenure AS a USING (census_tract_geoid)
ORDER BY c.census_tract_geoid
