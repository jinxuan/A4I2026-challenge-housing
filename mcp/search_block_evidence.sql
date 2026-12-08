-- search_block_evidence(query, census_tract_geoid)
-- Metro-wide top 20 (same as a4i_housing.search_complaints) UNION the top 20 inside the tract.
-- Distance metric: VECTOR_SEARCH default (EUCLIDEAN on unit vectors), to stay on the same scale
-- as search_complaints.cosine_distance, which the PLAN thresholds (0.85 / 0.90) were set against.
WITH q AS (
  SELECT AI.EMBED(@query, connection_id => 'us.a4i-vertex', endpoint => 'gemini-embedding-2').result AS query_vec
),
metro AS (
  SELECT 'metro' AS scope, base.request_id, base.block_address, base.census_tract_geoid, base.property_type,
         base.raw_complaint_type, base.inspection_status, base.closed_date,
         ROUND(distance, 4) AS cosine_distance, ROUND(1 - distance, 4) AS similarity,
         base.eligible, base.exclusion_reason, base.complaint_narrative
  FROM VECTOR_SEARCH(TABLE a4i_housing.complaints_scored, 'embedding', (SELECT query_vec FROM q),
                     query_column_to_search => 'query_vec', top_k => 20,
                     options => '{"use_brute_force": true}')
),
tract AS (
  SELECT 'tract' AS scope, base.request_id, base.block_address, base.census_tract_geoid, base.property_type,
         base.raw_complaint_type, base.inspection_status, base.closed_date,
         ROUND(distance, 4) AS cosine_distance, ROUND(1 - distance, 4) AS similarity,
         base.eligible, base.exclusion_reason, base.complaint_narrative
  FROM VECTOR_SEARCH((SELECT * FROM a4i_housing.complaints_scored WHERE census_tract_geoid = @census_tract_geoid),
                     'embedding', (SELECT query_vec FROM q),
                     query_column_to_search => 'query_vec', top_k => 20,
                     options => '{"use_brute_force": true}')
)
SELECT * FROM metro UNION ALL SELECT * FROM tract
ORDER BY scope, cosine_distance
